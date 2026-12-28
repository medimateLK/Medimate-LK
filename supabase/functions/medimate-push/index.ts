import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import webpush from "npm:web-push@3.6.7";

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error("Missing server secret: " + name);
  return value;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 500);
}


async function dispatchReminderEmails(admin: any) {
  // Reuse the existing SOS Resend configuration; never expose sender secrets to the browser.
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("SOS_SENDER_EMAIL");
  if (!apiKey || !from) return { configured: false, accepted: 0, failed: 0 };
  const { data: jobs, error } = await admin.rpc("claim_medimate_reminder_email_jobs");
  if (error) {
    console.error("Reminder email queue unavailable");
    return { configured: true, accepted: 0, failed: 0, queueAvailable: false };
  }
  let accepted = 0, failed = 0;
  for (const job of jobs || []) {
    let ok = false;
    try {
      if (Date.parse(job.expires_at) > Date.now()) {
        const upcoming = job.kind === "upcoming";
        const sent = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json",
            "Idempotency-Key": "medimate-reminder-" + job.id },
          body: JSON.stringify({
            from, to: [job.recipient_email],
            subject: upcoming ? "Medi-Mate: Scheduled care reminder" : "Medi-Mate: Care confirmation needed",
            text: (upcoming ? "A scheduled care time is approaching within five minutes. Please open Medi-Mate to review." :
              "A scheduled care confirmation is not recorded. Please check the care status in Medi-Mate.") +
              "\nhttps://medimatelk.github.io/Medimate-LK/",
          }),
          signal: AbortSignal.timeout(10000),
        });
        ok = sent.ok;
      }
    } catch (_error) { /* Retry while relevant; do not log addresses or provider response. */ }
    const now = new Date().toISOString();
    const { error: updateError } = await admin.from("medimate_reminder_email_jobs").update({
      status: ok ? "sent" : "failed", sent_at: ok ? now : null, updated_at: now,
      next_attempt_at: new Date(Date.now() + 60000).toISOString(),
    }).eq("id", job.id).eq("status", "processing").eq("attempts", job.attempts);
    if (ok && !updateError) accepted++; else failed++;
  }
  return { configured: true, accepted, failed, queueAvailable: true };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok");
  if (req.method !== "POST") return response({ error: "POST required" }, 405);

  try {
    const supabaseUrl = requiredEnv("SUPABASE_URL");
    const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: pushConfig, error: configError } = await admin.rpc("get_medimate_push_config");
    if (configError || !pushConfig?.vapid_public_key || !pushConfig?.vapid_private_key || !pushConfig?.dispatch_token) {
      console.error("Web Push configuration is unavailable", configError?.message || "");
      return response({ error: "Web Push server configuration is unavailable." }, 503);
    }
    if (req.headers.get("x-medimate-dispatch-token") !== pushConfig.dispatch_token) {
      return response({ error: "Unauthorized dispatcher" }, 401);
    }
    const emailPromise = dispatchReminderEmails(admin).catch(() => ({ configured: true, accepted: 0, failed: 0, queueAvailable: false }));
    const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:medimate.lk@gmail.com";
    webpush.setVapidDetails(vapidSubject, pushConfig.vapid_public_key, pushConfig.vapid_private_key);

    const now = new Date();
    const staleLease = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
    await admin.from("push_delivery_jobs")
      .update({ status: "pending", updated_at: now.toISOString() })
      .eq("status", "processing")
      .lt("updated_at", staleLease);

    const { data: jobs, error: queryError } = await admin.from("push_delivery_jobs")
      .select("id,notification_id,recipient_user_id,subscription_id,attempts")
      .in("status", ["pending", "failed"])
      .lte("next_attempt_at", now.toISOString())
      .order("created_at", { ascending: true })
      .limit(50);
    if (queryError) return response({ error: "Could not load pending push jobs" }, 500);

    let sent = 0;
    let expired = 0;
    let failed = 0;
    let skipped = 0;

    for (const job of jobs || []) {
      const claimedAt = new Date().toISOString();
      const { data: claimed, error: claimError } = await admin.from("push_delivery_jobs")
        .update({
          status: "processing",
          attempts: Number(job.attempts || 0) + 1,
          updated_at: claimedAt,
        })
        .eq("id", job.id)
        .in("status", ["pending", "failed"])
        .lte("next_attempt_at", claimedAt)
        .select("id")
        .maybeSingle();

      if (claimError || !claimed) {
        skipped += 1;
        continue;
      }

      const { data: subscription, error: subscriptionError } = await admin.from("push_subscriptions")
        .select("id,endpoint,p256dh,auth")
        .eq("id", job.subscription_id)
        .eq("user_id", job.recipient_user_id)
        .maybeSingle();

      if (subscriptionError || !subscription) {
        await admin.from("push_delivery_jobs")
          .update({
            status: "cancelled",
            updated_at: new Date().toISOString(),
            last_error: "The browser subscription no longer exists.",
          })
          .eq("id", job.id);
        skipped += 1;
        continue;
      }

      const { data: notification } = await admin.from("notifications")
        .select("id,category,metadata")
        .eq("id", job.notification_id)
        .eq("recipient_user_id", job.recipient_user_id)
        .maybeSingle();

      const metadata = notification?.metadata && typeof notification.metadata === "object"
        ? notification.metadata as Record<string, unknown>
        : {};
      const canConfirmDose = notification?.category === "medication"
        && typeof metadata.schedule_id === "string"
        && typeof metadata.scheduled_for === "string"
        && Date.parse(metadata.scheduled_for) <= Date.now();
      const safeActions = canConfirmDose
        ? [
            { action: "mark-taken", title: "Mark taken" },
            { action: "snooze", title: "Snooze 5 min" },
          ]
        : [];

      const lockScreenSafePayload = {
        title: metadata.reminder_kind === "upcoming" ? "Medi-Mate reminder" : "Medi-Mate care update",
        body: metadata.reminder_kind === "upcoming" ? "A care time is approaching. Open Medi-Mate to review." : "Open Medi-Mate to review a new care notification.",
        url: "https://medimatelk.github.io/Medimate-LK/",
        tag: "medimate-notification-" + job.notification_id,
        notification_id: job.notification_id,
        actions: safeActions,
      };

      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(lockScreenSafePayload),
          { TTL: 120, urgency: "high" },
        );

        const { error: sentError } = await admin.from("push_delivery_jobs")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            last_error: null,
          })
          .eq("id", job.id);
        if (sentError) {
          console.error("Push delivery status update failed", sentError);
          failed += 1;
        } else {
          sent += 1;
        }
      } catch (error) {
        const statusCode = Number((error as { statusCode?: number })?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_delivery_jobs")
            .update({
              status: "cancelled",
              updated_at: new Date().toISOString(),
              last_error: "Push provider reported an expired subscription.",
            })
            .eq("id", job.id);
          await admin.from("push_subscriptions").delete().eq("id", subscription.id);
          expired += 1;
          continue;
        }

        const attempts = Number(job.attempts || 0) + 1;
        const delayMinutes = Math.min(60, Math.pow(2, Math.min(attempts, 6)));
        await admin.from("push_delivery_jobs")
          .update({
            status: "failed",
            next_attempt_at: new Date(Date.now() + delayMinutes * 60 * 1000).toISOString(),
            updated_at: new Date().toISOString(),
            last_error: safeError(error),
          })
          .eq("id", job.id);
        failed += 1;
      }
    }

    return response({
      success: true,
      email: await emailPromise,
      selected: jobs?.length || 0,
      sent,
      expired,
      failed,
      skipped,
    });
  } catch (error) {
    console.error("medimate-push dispatch error", safeError(error));
    return response({ error: "Push dispatcher is not configured or could not complete the batch." }, 500);
  }
});
