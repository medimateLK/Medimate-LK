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
    renotify: false,
    requireInteraction: true,
    vibrate: [180, 90, 180],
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
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(target.toString());
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target.toString());
  })());
});
