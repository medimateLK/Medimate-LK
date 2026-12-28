import { supabase } from "./supabase";

const BASE_URL = import.meta.env.BASE_URL || "/";
const VAPID_PUBLIC_KEY = import.meta.env?.VITE_MEDIMATE_VAPID_PUBLIC_KEY || "BNMgbKbTn4krRoe0cnj1hXAmtweyDjuxbZZXTb6L8PDG7zxwXrrIuCnKrsh9MhClYhWtB5hoR6covcsUVr5fHwI";

export function decodeVapidPublicKey(base64String) {
  if (typeof base64String !== "string" || !base64String.trim()) {
    throw new Error("The Web Push public key is not configured for this deployment.");
  }
  const normalized = base64String.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export function getPushPlatformSupport() {
  const isIOS = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true);
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { supported: false, reason: "Notifications are available only in a supported browser." };
  }
  if (isIOS && !standalone) {
    return {
      supported: false,
      reason: "On iPhone or iPad, add Medi-Mate to the Home Screen and open it from that icon before enabling notifications.",
    };
  }
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return { supported: false, reason: "This browser or operating system does not support Web Push notifications." };
  }
  if (!VAPID_PUBLIC_KEY) {
    return { supported: true, configured: false, reason: "The server's Web Push public key has not been configured for this app build yet." };
  }
  return { supported: true, configured: true, reason: "" };
}

export async function getPushDeviceState(user) {
  const platform = getPushPlatformSupport();
  if (!platform.supported) return { ...platform, permission: "unsupported", subscribed: false };
  const permission = Notification.permission;
  const registration = await navigator.serviceWorker.getRegistration(BASE_URL);
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  if (!subscription || !user?.id || permission !== "granted") return { ...platform, permission, subscribed: false };
  // The browser may retain a subscription from a different account or a failed upsert.
  const { data, error } = await supabase.from("push_subscriptions")
    .select("id,expiration_time").eq("user_id", user.id).eq("endpoint", subscription.endpoint).maybeSingle();
  if (error) throw new Error("Could not verify the account notification registration: " + error.message);
  const valid = !!data && (!data.expiration_time || Date.parse(data.expiration_time) > Date.now());
  return { ...platform, permission, subscribed: valid };
}

export async function enablePushNotifications(user) {
  if (!user?.id) throw new Error("Sign in before enabling notifications.");
  const platform = getPushPlatformSupport();
  if (!platform.supported) throw new Error(platform.reason);
  if (!platform.configured) throw new Error(platform.reason);
  let permission = Notification.permission;
  if (permission !== "granted") permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(permission === "denied"
      ? "Notifications are blocked. Allow them in your browser or phone settings, then try again."
      : "Notification permission was not granted.");
  }
  const workerUrl = new URL("service-worker.js", window.location.origin + BASE_URL).toString();
  const registration = await navigator.serviceWorker.register(workerUrl, { scope: BASE_URL, updateViaCache: "none" });
  // Never hang forever if the worker cannot activate. The user gets a retryable error.
  let timer;
  try {
    await Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Notification service could not start. Reload and try again.")), 12000);
    })]);
  } finally { clearTimeout(timer); }
  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    const configuredKey = decodeVapidPublicKey(VAPID_PUBLIC_KEY);
    const actualKey = subscription.options?.applicationServerKey;
    const bytes = actualKey ? new Uint8Array(actualKey) : null;
    const wrongKey = bytes && (bytes.length !== configuredKey.length || bytes.some((b, i) => b !== configuredKey[i]));
    const { data, error } = await supabase.from("push_subscriptions").select("id")
      .eq("user_id", user.id).eq("endpoint", subscription.endpoint).maybeSingle();
    if (error) throw new Error("Could not verify this browser's account registration: " + error.message);
    if (wrongKey || !data) {
      // Do not reuse another account's endpoint on a shared browser.
      if (!await subscription.unsubscribe()) throw new Error("Could not renew the browser registration. Try again.");
      subscription = null;
    }
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidPublicKey(VAPID_PUBLIC_KEY),
    });
  }
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error("The browser returned an incomplete push subscription. Please try again.");
  }
  const { error } = await supabase.from("push_subscriptions").upsert({
    user_id: user.id,
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    expiration_time: subscription.expirationTime ? new Date(subscription.expirationTime).toISOString() : null,
    updated_at: new Date().toISOString(),
    last_seen_at: new Date().toISOString(),
  }, { onConflict: "user_id,endpoint" });
  if (error) throw new Error("The browser subscribed, but the account could not save the subscription: " + error.message);
  return { permission, subscribed: true };
}

export async function disablePushNotifications(user) {
  if (!user?.id || !("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration(BASE_URL);
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  if (!subscription) return;
  const { error } = await supabase.from("push_subscriptions")
    .delete()
    .eq("user_id", user.id)
    .eq("endpoint", subscription.endpoint);
  if (error) throw new Error("Could not remove the saved notification subscription: " + error.message);
  await subscription.unsubscribe();
}
