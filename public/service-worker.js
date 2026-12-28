const DEFAULT_TITLE = "Medi-Mate care update";
const DEFAULT_BODY = "Open Medi-Mate to review a new care notification.";

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_error) {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title : DEFAULT_TITLE;
  const options = {
    body: typeof data.body === "string" ? data.body : DEFAULT_BODY,
    icon: new URL("medimate-icon.png", self.registration.scope).toString(),
    badge: new URL("medimate-icon.png", self.registration.scope).toString(),
    tag: typeof data.tag === "string" ? data.tag : "medimate-care-update",
    renotify: true,
    silent: false,
    requireInteraction: true,
    vibrate: [180, 90, 180],
    actions: Array.isArray(data.actions)
      ? data.actions.filter((action) =>
          action && ["mark-taken", "snooze"].includes(action.action) &&
          typeof action.title === "string"
        ).slice(0, 2)
      : [],
    data: {
      url: typeof data.url === "string" ? data.url : self.registration.scope,
      notificationId: typeof data.notification_id === "string" ? data.notification_id : null,
    },
    timestamp: Date.now(),
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    typeof event.notification.data?.url === "string" ? event.notification.data.url : self.registration.scope,
    self.registration.scope,
  );
  // Never navigate to a foreign origin or outside this app's scope.
  const scope = new URL(self.registration.scope);
  if (target.origin !== scope.origin || !target.pathname.startsWith(scope.pathname)) return;
  const notificationId = event.notification.data?.notificationId;
  if (typeof notificationId === "string") {
    target.searchParams.set("medimate_notification_id", notificationId);
    target.searchParams.set(
      "medimate_push_action",
      ["mark-taken", "snooze"].includes(event.action) ? event.action : "review",
    );
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client && client.url?.startsWith(self.registration.scope)) {
        await client.focus();
        if ("navigate" in client) await client.navigate(target.toString());
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target.toString());
  })());
});
