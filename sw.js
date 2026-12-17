// Service worker: lets the reviewer open without internet.
//
// Online  -> always try the network first, so new or corrected questions show up,
//            and keep a copy of every app file.
// Offline -> (or when the network takes too long) use the saved copy.
//
// The "Download for offline" button (js/offline.js) fills the same cache in one go.
const CACHE = "reviewer-v1"; // keep in sync with js/offline.js
const SLOW_NETWORK_MS = 2500; // wait this long before using the saved copy
const SKIP_WAIT_MS = 10000; // after a slow or failed request, stop waiting for this long
const APP_FILE = /(\/|\.(html|css|js|json|woff2|png|webmanifest))$/; // not the PDFs/PPTX

let skipWaitUntil = 0;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("reviewer-") && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || !APP_FILE.test(url.pathname)) return;

  const fromNetwork = fetch(request.url, { cache: "no-cache" }).then(async (response) => {
    if (response.ok) await (await caches.open(CACHE)).put(url.origin + url.pathname, response.clone());
    return response;
  });
  event.waitUntil(fromNetwork.catch(() => {})); // finish saving even if the copy was used
  event.respondWith(respond(request, url, fromNetwork));
});

async function respond(request, url, fromNetwork) {
  const cache = await caches.open(CACHE);
  let saved = await cache.match(url.origin + url.pathname);
  if (!saved && request.mode === "navigate") saved = await cache.match(self.registration.scope);
  if (!saved) return fromNetwork;
  if (Date.now() < skipWaitUntil) return saved;

  const tooSlow = new Promise((resolve) => setTimeout(resolve, SLOW_NETWORK_MS));
  const response = await Promise.race([fromNetwork.catch(() => null), tooSlow]);
  if (response && response.ok) return response;
  skipWaitUntil = Date.now() + SKIP_WAIT_MS;
  return saved;
}
