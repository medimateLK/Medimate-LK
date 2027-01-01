import React, { useEffect, useRef, useState } from "react";
import { BellRing, Volume2, X, CheckCircle2, Clock } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCare } from "../context/CareContext";
import { supabase } from "../lib/supabase";
import { enablePushNotifications, getPushDeviceState } from "../lib/pushNotifications";

import {resolveReminder, nextReminder, matchingNoticeIds, reminderFailure} from '../lib/reminderState';

export default function NotificationRuntime({ onNavigate, pushRequest }) {
  const { user } = useAuth();
  const { data, busy, refresh, setPatientId, error: careError } = useCare();
  const [pushState, setPushState] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const dismissed = useRef(new Set());
  const handledPush = useRef(null);
  const saving = useRef(false);
  const active = resolveReminder(data.notifications.find(n => n.id === activeId), data);
  const activeAlert = active?.row;
  const audioContext = useRef(null);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!user?.id) return () => { alive = false; };
    const check = () => getPushDeviceState(user)
      .then((state) => { if (alive) setPushState(state); })
      .catch((error) => { if (alive) setPushError(error?.message || "Could not check phone notification support."); });
    check();
    const onVisible = () => { if (!document.hidden) check(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; window.removeEventListener("focus", onVisible); document.removeEventListener("visibilitychange", onVisible); };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || busy || careError || actionBusy) return;
    let next = null;
    if (pushRequest?.uid === user.id && handledPush.current !== pushRequest) {
      handledPush.current = pushRequest;
      next = resolveReminder(data.notifications.find(row => row.id === pushRequest.id), data);
      if (!next) {
        setNotice('This alert is no longer current. Check Notifications or your latest schedule.');
        onNavigate('notifications');
      }
    }
    if (!next && active) return;
    next ||= nextReminder(data, dismissed.current);
    if (next?.row.id === activeId) return;
    setActiveId(next?.row.id || null);
    setActionError('');
    if (!next) return;
    try { navigator.vibrate?.([180, 90, 180]); } catch (_error) {}
    if (soundEnabled) playAlarm();
  }, [data, busy, careError, actionBusy, user?.id, soundEnabled, activeId, pushRequest, onNavigate]);

  useEffect(() => () => {
    if (audioContext.current) audioContext.current.close().catch(() => {});
  }, []);

  async function refreshPush() {
    try {
      setPushState(await getPushDeviceState(user));
    } catch (error) {
      setPushError(error?.message || "Could not refresh notification status.");
    }
  }

  async function enablePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushError("");
    try {
      // Both operations originate from the explicit tap. Start permission first.
      const registration = enablePushNotifications(user);
      const audio = enableSound();
      await Promise.all([registration, audio]);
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

  function dismiss(alert) {
    for (const id of matchingNoticeIds(data, alert)) dismissed.current.add(id);
    setActionError('');
    setActiveId(null);
  }

  function review() {
    if (active.patient) setPatientId(active.patient.id);
    dismiss(active);
    onNavigate(active.row.category === 'device' ?
      (data.profile.role === 'guardian' ? 'device' : 'notifications') : 'schedule');
  }

  async function act(kind) {
    if (saving.current || busy || careError || !active?.dose) return;
    const checked = resolveReminder(active.row, data);
    if (!checked?.dose) {
      dismiss(active);
      setNotice('This reminder is no longer current. Review the latest schedule.');
      return;
    }
    saving.current = true;
    setActionBusy(true);
    setActionError('');
    setNotice('');
    try {
      const params = {p_schedule_id: checked.dose.scheduleId, p_scheduled_for: checked.dose.scheduledFor};
      const result = kind === 'taken'
        ? await supabase.rpc('confirm_medication_dose', params)
        : await supabase.rpc('snooze_medication_reminder', {...params, p_minutes: 5});
      if (result.error) throw result.error;
      dismiss(checked);
      const message = kind === 'taken' ?
        (result.data === 0 ? 'This dose was already confirmed.' : 'Confirmation recorded.') :
        'Reminder snoozed for five minutes.';
      setNotice(message);
      // A read-receipt failure must never suggest repeating a completed action.
      try {
        const {error} = await supabase.from('notifications').update({is_read: true})
          .eq('recipient_user_id', user.id).in('id', matchingNoticeIds(data, checked));
        if (error) throw error;
      } catch {
        setNotice(message + ' Some notifications may still appear unread.');
      }
      await refresh();
    } catch (e) {
      setActionError(reminderFailure(e));
      await refresh();
    } finally {
      saving.current = false;
      setActionBusy(false);
    }
  }

  const canEnablePush = pushState?.supported && pushState?.configured &&
    pushState.permission !== "denied" && !pushState.subscribed;
  const showSetupBanner = pushState?.supported && pushState?.configured &&
    pushState.permission !== 'denied' && !pushState.subscribed && !bannerDismissed;


  return <div className="mb-3">
    {notice && <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm" role="status">
      {notice}<button type="button" aria-label="Dismiss status" onClick={()=>setNotice('')}><X size={16}/></button>
    </div>}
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
      <section role="alertdialog" aria-modal="true" aria-labelledby="medimate-alert-title" className="panel w-full max-w-md max-h-[90dvh] overflow-y-auto space-y-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-100 p-3"><BellRing size={24}/></div>
          <div className="min-w-0 flex-1 break-words">
            <h2 id="medimate-alert-title" className="font-bold text-base">{activeAlert.title || "Medi-Mate care alert"}</h2>
            {active.patient && <p className="text-sm mt-2 font-semibold">{active.patient.full_name}</p>}
            {active.dose ? <>
              <p className="text-sm mt-1">{active.dose.items.map(i=>i.medicine.name).join(' + ')}</p>
              <p className="text-xs mt-1">{new Date(active.dose.scheduledFor).toLocaleString('en-LK',{dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Colombo'})} · Sri Lanka{active.slot ? ' · Slot '+active.slot : ''}</p>
            </> : <p className="text-sm mt-1">{activeAlert.body}</p>}
          </div>
          <button type="button" disabled={actionBusy} className="secondary-btn" onClick={()=>dismiss(active)} aria-label="Dismiss alert"><X size={16}/></button>
        </div>
        {active.dose && <p className="text-xs">Only mark this dose taken if the patient took all the medicines shown for this time.</p>}
        {(actionError || careError) && <p className="text-sm text-rose-700 dark:text-rose-300" role="alert">{actionError || 'Unable to check the latest records. Refresh before confirming.'}</p>}
        <div className="flex flex-wrap gap-2">
          {active.dose && <>
            <button type="button" className="primary-btn" disabled={actionBusy||busy||!!careError} onClick={()=>act('taken')}><CheckCircle2 size={15}/> Mark taken</button>
            <button type="button" className="secondary-btn" disabled={actionBusy||busy||!!careError} onClick={()=>act('snooze')}><Clock size={15}/> Snooze 5 min</button>
          </>}
          <button type="button" className="secondary-btn" disabled={actionBusy} onClick={review}>{activeAlert.category==='device'?'Review update':'Review schedule'}</button>
        </div>
      </section>
    </div>}
  </div>;
}
