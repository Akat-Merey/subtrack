// Service worker of the client app. It makes the app installable ("Add to home screen")
// and shows a simple offline message; all data always comes fresh from the server.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(
      () => new Response("<meta name=viewport content='width=device-width'><p style='font-family:sans-serif;padding:24px'>No internet connection. Try again when you are online.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } }),
    ),
  );
});
