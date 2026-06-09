/* Minimal service worker for PWA installability without caching app bundles. */

const CACHE_NAME = "onestop-shell-v3";

// Cache only low-risk static assets. Avoid caching the HTML shell or JS/CSS bundles,
// which can mix old and new deploys during refreshes.
const PRECACHE_URLS = [
  "/logo.png",
  "/manifest-app.webmanifest",
  "/manifest-admin.webmanifest",
  "/manifest-mobile.webmanifest",
  "/manifest-ess.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
      } catch {
        // ignore
      }
      await self.clients.claim();
    })()
  );
});

// Push notifications (Web Push / iOS installed web app push).
self.addEventListener("push", (event) => {
  const fallback = {
    title: "1Stop",
    body: "You have a new notification.",
    data: {},
  };

  const payload = (() => {
    try {
      if (!event?.data) return fallback;
      const txt = event.data.text();
      if (!txt) return fallback;
      return { ...fallback, ...(JSON.parse(txt) || {}) };
    } catch {
      return fallback;
    }
  })();

  const title = String(payload.title || fallback.title);
  const options = {
    body: String(payload.body || payload.message || fallback.body),
    icon: payload.icon || "/logo.png",
    badge: payload.badge || "/logo.png",
    data: payload.data || payload,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification?.close?.();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = data?.url || data?.href || "/";

  event.waitUntil(
    (async () => {
      try {
        const allClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const client of allClients) {
          if ("focus" in client) {
            client.postMessage({ type: "notificationclick", data });
            await client.focus();
            try {
              await client.navigate(targetUrl);
            } catch {
              // ignore
            }
            return;
          }
        }
        await self.clients.openWindow(targetUrl);
      } catch {
        // ignore
      }
    })()
  );
});

// Network-only for navigations and app bundles. Cache-first only for low-risk same-origin assets.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  // Let the browser handle SPA navigations natively (Firebase rewrites → index.html).
  // Intercepting navigate + fetch() causes Chrome FetchEvent warnings when the response is 404.
  if (req.mode === "navigate") {
    return;
  }

  // Never intercept app/runtime bundles; rely on normal HTTP caching for hashed assets.
  if (
    req.destination === "script" ||
    req.destination === "style" ||
    req.destination === "font" ||
    req.destination === "worker"
  ) {
    event.respondWith(fetch(req));
    return;
  }

  // Low-risk static assets: cache-first, then network.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (!res || !res.ok) return res;
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => cached);
    })
  );
});
