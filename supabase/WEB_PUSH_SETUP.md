# Medi-Mate Web Push deployment and operations

Web Push is implemented for the GitHub Pages PWA using a Service Worker, Push API subscriptions, Supabase Vault, a server-only Edge Function and a one-minute pg_net dispatcher. Never commit VAPID private keys, the dispatcher token, Supabase service-role credentials, or patient data.

## Current production configuration

- Supabase project: `ydoshqpfdcquryungybs`
- Edge Function: `medimate-push` (deployed; caller authentication is the private dispatcher header)
- Edge Function: `medimate-device` (deployed; existing device token/API contract preserved)
- Browser public VAPID key: configured in `src/lib/pushNotifications.js` (public by design)
- Private VAPID key and dispatcher token: stored in Supabase Vault as `medimate_vapid_private_key` and `medimate_push_dispatch_token`
- VAPID public key: also stored in Vault as `medimate_vapid_public_key`
- Dispatcher URL: stored in Vault as `medimate_push_function_url`
- Cron job: `medimate-minute-push-dispatch`, every minute
- Queue: `public.push_delivery_jobs`
- Browser subscriptions: `public.push_subscriptions`

The Edge Function retrieves the VAPID private key and dispatcher token through `public.get_medimate_push_config()`. That RPC is executable only by `service_role`. The private values are not present in the browser bundle or repository.

## User opt-in

Permission is intentionally requested from a user gesture, not automatically on page load. Browsers may reject unsolicited permission prompts.

- Android Chrome and supported desktop browsers: sign in, open **Account Settings → Phone notifications**, then choose **Enable notifications**.
- iPhone/iPad: open Medi-Mate in Safari, choose **Share → Add to Home Screen**, open it from the Home Screen icon, sign in, and enable notifications in Account Settings. iOS/iPadOS Web Push requires a Home Screen web app on supported versions; an ordinary Safari tab is not sufficient.
- Each browser/device has its own subscription. Guardian and Patient accounts must enable notifications on their own devices.
- A user can disable a subscription for the current browser from the same settings card.

## Delivery and privacy

Database notification inserts enqueue one push job per active browser subscription. The dispatcher claims jobs, retries transient failures with backoff, removes expired subscriptions (HTTP 404/410), and records delivery status. Push previews intentionally use generic text so medication names and other health details are not exposed on lock screens. The user opens Medi-Mate to review the care notification.

For dose reminders, the existing Colombo-time reminder jobs create in-app notification records. The push trigger fans those records out to subscribed browsers. Dose confirmation and five-minute snooze actions are authenticated through the existing Supabase RPC authorization checks.

## Operational verification

Check:
- `public.push_subscriptions` for per-user browser subscriptions (do not export endpoint keys or auth material).
- `public.push_delivery_jobs` for pending, processing, sent, failed and cancelled jobs.
- Supabase Edge Function logs for `medimate-push`.
- `cron.job` for the active `medimate-minute-push-dispatch` schedule.
- `net._http_response` for the dispatcher HTTP response status.

Do not send test notifications to real customer accounts. Use a developer-owned test account and device. A successful HTTP response from the push service means the provider accepted the notification; it does not prove that a person saw it.

## Platform limitations

Web Push is supported by Android Chrome and supported desktop browsers. iOS/iPadOS support requires a Home Screen web app on a supported OS release. Sound, vibration, banners and lock-screen presentation remain subject to the user's OS/browser settings, Focus modes, battery optimization and connectivity. Web Push cannot guarantee delivery at an exact second or override operating-system suppression. The in-app alert modal includes a user-gesture sound fallback while the app is open.
