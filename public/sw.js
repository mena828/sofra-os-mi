const STATIC_CACHE = "sofraos-static-v2";
const PAGE_CACHE = "sofraos-pages-v2";
const APP_SHELL_ROUTES = [
  "/",
  "/pos",
  "/kds",
  "/dashboard",
  "/queue",
  "/manifest.json",
  "/images/logo.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGE_CACHE)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL_ROUTES.map((route) =>
            fetch(route, { cache: "reload" })
              .then((res) => {
                if (res && res.ok) return cache.put(route, res);
              })
              .catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== PAGE_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    fetch(request)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/webpack-hmr")
  ) {
    return;
  }

  // 1. Immutable Next.js static chunks, images, fonts -> Cache-First (instant offline POS/KDS load)
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname.endsWith(".woff2") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".jpg") ||
    url.pathname.endsWith(".svg")
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200 && response.type === "basic") {
            const cloned = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, cloned));
          }
          return response;
        });
      })
    );
    return;
  }

  // 2. Page navigations (/pos, /kds, /dashboard, etc.) -> Network-First with fast 2.5s timeout + offline shell fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetchWithTimeout(request, 2500)
        .then((response) => {
          if (response && response.status === 200 && response.type === "basic") {
            const cloned = response.clone();
            const clonedPath = response.clone();
            caches.open(PAGE_CACHE).then((cache) => {
              cache.put(request, cloned);
              cache.put(url.pathname, clonedPath);
            });
          }
          return response;
        })
        .catch(async () => {
          const exact = await caches.match(request, { ignoreSearch: true });
          if (exact) return exact;
          const byPath = await caches.match(url.pathname);
          if (byPath) return byPath;
          return (await caches.match("/pos")) || (await caches.match("/"));
        })
    );
    return;
  }

  // 3. Other same-origin GETs (RSC payloads, manifest, etc.) -> Network-First with cache fallback
  event.respondWith(
    fetchWithTimeout(request, 2500)
      .then((response) => {
        if (response && response.status === 200 && response.type === "basic") {
          const cloned = response.clone();
          caches.open(PAGE_CACHE).then((cache) => cache.put(request, cloned));
        }
        return response;
      })
      .catch(async () => {
        return (
          (await caches.match(request)) ||
          (await caches.match(request, { ignoreSearch: true }))
        );
      })
  );
});
