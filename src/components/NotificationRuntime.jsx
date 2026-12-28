import React, { useEffect, useRef, useState } from "react";
import { BellRing, Volume2, X, CheckCircle2, Clock, ShieldAlert } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCare } from "../context/CareContext";
import { supabase } from "../lib/supabase";
import { enablePushNotifications, getPushDeviceState } from "../lib/pushNotifications";

export default function NotificationRuntime({ onNavigate }) {
  const { user } = useAuth();
  const { data, role, busy, refresh } = useCare();
  const [pushState, setPushState] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [activeAlert, setActiveAlert] = useState(null);
  const seenIds = useRef(new Set());
  const initialized = useRef(false);
  const audioContext = useRef(null);
  const snoozeTimer = useRef(null);

  useEffect(() => {
    let alive = true;
    if (!user?.id) return () => { alive = false; };
    getPushDeviceState()
      .then((state) => { if (alive) setPushState(state); })
      .catch((error) => { if (alive) setPushError(error?.message || "Could not check phone notification support."); });
    return () => { alive = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || busy) return;
    const rows = data.notifications || [];
    if (!initialized.current) {
      rows.forEach((row) => seenIds.current.add(row.id));
      initialized.current = true;
      return;
    }
    const fresh = rows.filter((row) => row.id && !seenIds.current.has(row.id));
    fresh.forEach((row) => seenIds.current.add(row.id));
    const important = fresh.find((row) => ["medication", "device"].includes(row.category));
    if (!important) return;
    setActiveAlert(important);
    try { navigator.vibrate?.([180, 90, 180]); } catch (_error) {}
    if (soundEnabled) playAlarm();
  }, [data.notifications, busy, user?.id, soundEnabled]);

  useEffect(() => {
    if (!user?.id) return;
    const url = new URL(window.location.href);
    const action = url.searchParams.get("medimate_push_action");
    const notificationId = url.searchParams.get("medimate_notification_id");
    if (!action || !notificationId) return;

    url.searchParams.delete("medimate_push_action");
    url.searchParams.delete("medimate_notification_id");
    window.history.replaceState({}, "", url.toString());

    let active = true;
    (async () => {
      const { data: notification, error } = await supabase.from("notifications")
        .select("*")
        .eq("id", notificationId)
        .eq("recipient_user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      if (!notification || !active) return;

      if (action === "mark-taken") {
        const metadata = notification.metadata || {};
        if (!metadata.schedule_id || !metadata.scheduled_for) {
          setActiveAlert(notification);
          onNavigate?.("schedule");
          return;
        }
        const { error: confirmationError } = await supabase.rpc("confirm_medication_dose", {
          p_schedule_id: metadata.schedule_id,
          p_scheduled_for: metadata.scheduled_for,
        });
        if (confirmationError) throw confirmationError;
        setActiveAlert(null);
        await refresh();
        return;
      }

      if (action === "snooze") {
        if (snoozeTimer.current) window.clearTimeout(snoozeTimer.current);
        setActiveAlert(null);
        snoozeTimer.current = window.setTimeout(() => {
          setActiveAlert(notification);
          if (soundEnabled) playAlarm();
        }, 5 * 60 * 1000);
        return;
      }

      setActiveAlert(notification);
    })().catch((error) => {
      if (active) setPushError(error?.message || "The notification action could not be completed. Open the Medi-Mate notification centre to review it.");
    });

    return () => { active = false; };
  }, [user?.id, refresh, onNavigate, soundEnabled]);

  useEffect(() => () => {
    if (snoozeTimer.current) window.clearTimeout(snoozeTimer.current);
    if (audioContext.current) audioContext.current.close().catch(() => {});
  }, []);

  async function refreshPush() {
    try {
      setPushState(await getPushDeviceState());
    } catch (error) {
      setPushError(error?.message || "Could not refresh notification status.");
    }
  }

  async function enablePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushError("");
    try {
      await enablePushNotifications(user);
      await refreshPush();
      setBannerDismissed(true);
    } catch (error) {
      setPushError(error?.message || "Could not enable phone notifications.");
    } finally {
      setPushBusy(false);
    }
  }

  async function enableSound() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("This browser does not support the in-app alarm sound.");
      if (!audioContext.current) audioContext.current = new AudioContextClass();
      await audioContext.current.resume();
      setSoundEnabled(true);
      playAlarm();
    } catch (error) {
      setPushError(error?.message || "Could not enable alarm sound.");
    }
  }

  function playAlarm() {
    const context = audioContext.current;
    if (!context || context.state !== "running") return;
    const now = context.currentTime;
    [0, 0.28, 0.56].forEach((offset) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.19);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + offset);
      oscillator.stop(now + offset + 0.2);
    });
  }

  function snooze() {
    if (!activeAlert) return;
    const pending = activeAlert;
    setActiveAlert(null);
    if (snoozeTimer.current) window.clearTimeout(snoozeTimer.current);
    snoozeTimer.current = window.setTimeout(() => {
      setActiveAlert(pending);
      if (soundEnabled) playAlarm();
    }, 5 * 60 * 1000);
  }

  async function markTaken() {
    const metadata = activeAlert?.metadata || {};
    if (!metadata.schedule_id || !metadata.scheduled_for) {
      onNavigate?.("schedule");
      setActiveAlert(null);
      return;
    }
    try {
      const { error } = await supabase.rpc("confirm_medication_dose", {
        p_schedule_id: metadata.schedule_id,
        p_scheduled_for: metadata.scheduled_for,
      });
      if (error) throw error;
      setActiveAlert(null);
      await refresh();
    } catch (error) {
      setPushError(error?.message || "Could not record the confirmation. Open the schedule and try again.");
    }
  }

  const canEnablePush = pushState?.supported && pushState?.configured &&
    pushState.permission !== "denied" && !pushState.subscribed;
  const showSetupBanner = pushState?.supported && pushState?.configured &&
    pushState.permission !== 'denied' && !pushState.subscribed && !bannerDismissed;
  const metadata = activeAlert?.metadata || {};

  return <>
    {showSetupBanner && <div className="mx-3 mt-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950 p-3 flex flex-col sm:flex-row sm:items-center gap-3" role="region" aria-label="Phone notification setup">
      <BellRing className="text-teal-800 dark:text-teal-200 shrink-0" size={20}/>
      <div className="min-w-0 flex-1">
        <strong className="text-sm">Enable phone notifications</strong>
        <p className="text-xs text-slate-700 dark:text-slate-200">Allow Medi-Mate to show care alerts when this app is closed. You can change this later in Account Settings.</p>
      </div>
      {canEnablePush && <button type="button" className="primary-btn" disabled={pushBusy} onClick={enablePush}>{pushBusy?"Enabling…":"Enable notifications"}</button>}
      <button type="button" className="secondary-btn" onClick={()=>setBannerDismissed(true)} aria-label="Dismiss notification setup"><X size={16}/></button>
    </div>}
    {pushState?.supported && pushState?.permission === "denied" && !bannerDismissed && <div className="mx-3 mt-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950 p-3 text-xs" role="alert">
      Phone notifications are blocked by this browser or operating system. Open the browser/site notification settings, allow Medi-Mate, then reload and enable notifications again. iPhone/iPad users must open the Home Screen app.
      <button type="button" className="ml-2 underline" onClick={()=>setBannerDismissed(true)}>Dismiss</button>
    </div>}
    {pushState?.supported && !pushState.configured && !bannerDismissed && <div className="mx-3 mt-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-3 text-xs" role="status">
      Phone push is not configured on the server yet. In-app alerts work while Medi-Mate is open; OS pop-ups require the administrator to finish Web Push setup.
      <button type="button" className="ml-2 underline" onClick={()=>setBannerDismissed(true)}>Dismiss</button>
    </div>}
    {pushState && !pushState.supported && !bannerDismissed && <div className="mx-3 mt-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-3 text-xs" role="status">
      {pushState.reason}
      <button type="button" className="ml-2 underline" onClick={()=>setBannerDismissed(true)}>Dismiss</button>
    </div>}
    {!soundEnabled && <div className="mx-3 mt-2 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span>Enable a foreground alarm sound for reminders while Medi-Mate is open.</span>
      <button type="button" className="secondary-btn shrink-0" onClick={enableSound}><Volume2 size={14}/> Enable sound</button>
    </div>}
    {pushError && <p className="mx-3 mt-2 text-xs text-rose-600 dark:text-rose-300" role="alert">{pushError}</p>}
    {activeAlert && <div className="fixed inset-0 z-[100] bg-slate-950/60 grid place-items-center p-4">
      <section role="alertdialog" aria-modal="true" aria-labelledby="medimate-alert-title" className="panel w-full max-w-md space-y-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-100 p-3"><BellRing size={24}/></div>
          <div className="min-w-0 flex-1">
            <h2 id="medimate-alert-title" className="font-bold text-base">{activeAlert.title || "Medi-Mate care alert"}</h2>
            <p className="text-sm mt-1">{metadata.medicine_name ? metadata.medicine_name + (metadata.slot_number ? " · Slot " + metadata.slot_number : "") : activeAlert.body}</p>
            {metadata.scheduled_for && <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">Scheduled: {new Date(metadata.scheduled_for).toLocaleString("en-LK",{dateStyle:"medium",timeStyle:"short"})}</p>}
          </div>
          <button type="button" className="secondary-btn" onClick={()=>setActiveAlert(null)} aria-label="Dismiss alert"><X size={16}/></button>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">A dispenser/lid event reports device activity only. It does not prove that medicine was swallowed.</p>
        <div className="flex flex-wrap gap-2">
          {activeAlert.category==="medication" && role!=="doctor" && <button type="button" className="primary-btn" onClick={markTaken}><CheckCircle2 size={15}/> Mark taken</button>}
          {activeAlert.category==="medication" && <button type="button" className="secondary-btn" onClick={snooze}><Clock size={15}/> Snooze 5 min</button>}
          <button type="button" className="secondary-btn" onClick={()=>{setActiveAlert(null);onNavigate?.("schedule")}}>Review schedule</button>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">Snooze repeats only while this app remains open. Phone push and alarm delivery remain subject to device permissions and connectivity.</p>
      </section>
    </div>}
  </>;
}
