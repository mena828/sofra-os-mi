const STATIC_CACHE = "sofraos-static-v14";
const PAGE_CACHE = "sofraos-pages-v14";
const APP_SHELL_ROUTES = [
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/terminal",
  "/pos",
  "/kds",
  "/dashboard",
  "/queue",
  "/manifest.json?v=2",
  "/icons/icon-192.png?v=2",
  "/icons/badge-72.png?v=2",
  "/images/logo.jpg?v=2",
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
                if (res && res.ok && isCacheableResponse(res)) {
                  return cache.put(route, res);
                }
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

function isCacheableResponse(response) {
  if (!response || response.status !== 200 || response.type !== "basic") {
    return false;
  }
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  // NEVER cache private API JSON responses in shared Cache Storage
  if (contentType.includes("application/json")) {
    return false;
  }
  return true;
}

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

  // Never intercept data: URLs (e.g. Base64 images) or cross-origin requests
  if (request.url.startsWith("data:") || request.url.startsWith("blob:")) {
    return;
  }

  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/webpack-hmr")
  ) {
    return;
  }

  // 1. Immutable Next.js static chunks, public images, fonts -> Cache-First (instant offline POS/KDS load)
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
          if (isCacheableResponse(response)) {
            const cloned = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, cloned));
          }
          return response;
        });
      })
    );
    return;
  }

  // 2. HTML navigations & /pos shell -> Network-First with fast 3s timeout + offline shell fallback
  const acceptHeader = request.headers.get("accept") || "";
  if (
    request.mode === "navigate" ||
    acceptHeader.includes("text/html") ||
    url.pathname === "/pos" ||
    url.pathname.startsWith("/pos/")
  ) {
    event.respondWith(
      fetchWithTimeout(request, 3000)
        .then((response) => {
          if (isCacheableResponse(response)) {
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

  // 3. Other same-origin GETs (RSC payloads, manifest, etc.) -> Network-First without caching JSON
  event.respondWith(
    fetchWithTimeout(request, 3000)
      .then((response) => {
        if (isCacheableResponse(response)) {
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

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    try {
      data = { body: event.data ? event.data.text() : "" };
    } catch {
      data = {};
    }
  }
  const title = data.title || "SofraOS — تنبيه الإدارة";
  const body = data.body || "يوجد إشعار جديد أو طلب مراجعة في لوحة المدير";
  const url = data.url || "/dashboard";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png?v=2",
      badge: "/icons/badge-72.png?v=2",
      tag: data.tag || "sofra-manager-alert",
      renotify: true,
      data: { url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes("/dashboard") && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
