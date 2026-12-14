// Minimal service worker so ComplyHub can be installed as an app (PWA).
// It does not cache pay data: every page is fetched fresh from the server.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
