const topicRoutePattern = /^\/?#\/chat\/[A-Za-z0-9_-]{1,100}\/[A-Za-z0-9_-]{1,100}$/;

function notificationTarget(path) {
  return typeof path === "string" && topicRoutePattern.test(path)
    ? new URL(path, self.location.origin).href
    : null;
}

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let message;
  try { message = event.data?.json(); } catch { return; }
  const url = notificationTarget(message?.url);
  if (!url || typeof message.topicTitle !== "string" || typeof message.senderName !== "string" ||
      typeof message.preview !== "string" || typeof message.messageId !== "string") return;

  event.waitUntil(self.registration.showNotification("Discussion Portal SiCepat", {
    body: `Topik: ${message.topicTitle}\nPengirim: ${message.senderName}\n${message.preview}`,
    icon: "/media/sicepat-favicon.png",
    tag: `vdp-topic:${message.messageId}`,
    data: { url: new URL(url).hash },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = notificationTarget(event.notification.data?.url);
  if (!target) return;

  // Start navigation so the portal checks the current session and topic access.
  event.waitUntil(self.clients.openWindow(target));
});
