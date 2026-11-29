// Minimal service worker for installability only.
// Deliberately caches NOTHING: no pages, API responses, answers or credentials.
// Examinations require a live connection.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {
  // Pass-through to the network.
});
