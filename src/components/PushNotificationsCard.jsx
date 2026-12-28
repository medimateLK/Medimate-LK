import React, { useEffect, useState } from "react";
import { BellRing, BellOff, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { disablePushNotifications, enablePushNotifications, getPushDeviceState } from "../lib/pushNotifications";

export default function PushNotificationsCard() {
  const { user } = useAuth();
  const [state, setState] = useState({ checking: true, subscribed: false, permission: "default" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function refresh() {
    setError("");
    try {
      const next = await getPushDeviceState(user);
      setState({ ...next, checking: false });
    } catch (e) {
      setState((old) => ({ ...old, checking: false }));
      setError(e?.message || "Could not check notification support.");
    }
  }

  useEffect(() => {
    refresh();
    const onVisible = () => { if (!document.hidden) refresh(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.removeEventListener("focus", onVisible); document.removeEventListener("visibilitychange", onVisible); };
  }, [user?.id]);

  async function enable() {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await enablePushNotifications(user);
      setMessage("This browser is subscribed to Medi-Mate care notifications.");
      await refresh();
    } catch (e) {
      setError(e?.message || "Could not enable notifications.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await disablePushNotifications(user);
      setMessage("Notifications have been disabled for this browser.");
      await refresh();
    } catch (e) {
      setError(e?.message || "Could not disable notifications.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel">
    <div className="flex items-start gap-3">
      <div className="rounded-xl bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200 p-3"><BellRing size={21}/></div>
      <div className="min-w-0 flex-1">
        <h3 className="font-bold text-sm">Phone notifications</h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
          Receive care alerts when Medi-Mate is not open. Notification previews use generic text to protect private health information.
        </p>
      </div>
    </div>
    {state.checking ? <p className="text-xs mt-3" role="status">Checking this device…</p> :
      !state.supported ? <p className="text-xs mt-3" role="status">{state.reason}</p> :
      !state.configured ? <p className="text-xs mt-3" role="status">{state.reason} Ask the app administrator to complete Web Push setup.</p> :
      state.permission === "denied" ? <p className="text-xs mt-3" role="alert">Notifications are blocked in this browser. Open the site or app notification settings, allow Medi-Mate notifications, then return here.</p> :
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-600 dark:text-slate-300">{state.subscribed ? "Enabled on this browser" : "Not enabled on this browser"}</span>
        {state.subscribed ?
          <button type="button" className="secondary-btn" onClick={disable} disabled={busy}><BellOff size={15}/> {busy ? "Updating…" : "Disable on this device"}</button> :
          <button type="button" className="primary-btn" onClick={enable} disabled={busy}><BellRing size={15}/> {busy ? "Enabling…" : "Enable notifications"}</button>}
      </div>
    }
    <div className="mt-3 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
      <ShieldCheck size={14} className="shrink-0 mt-0.5"/>
      <p>Notifications depend on browser and operating-system support, permission settings and the server push service. Sound follows the phone's notification settings.</p>
    </div>
    {message && <p className="text-xs text-teal-700 dark:text-teal-300 mt-3" role="status">{message}</p>}
    {error && <p className="text-xs text-rose-700 dark:text-rose-300 mt-3" role="alert">{error}</p>}
  </section>;
}
