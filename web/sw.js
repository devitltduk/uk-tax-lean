// Keeps the calculator working offline once it has loaded: the page, its
// scripts, the font and the WebAssembly model are cached on first visit and
// served from the cache after that, refreshed in the background when online.
const CACHE = "uktax-v2";
const FILES = ["./", "index.html", "style.css", "app.js", "model.js", "state.js", "households.js", "fonts/archivo.woff2", "dist/uktax.mjs", "dist/uktax.wasm"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Stale-while-revalidate for this app's own files; anything else goes to the network.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith(new URL("./", location).pathname)) return;
  const key = url.pathname.endsWith("/") ? new Request(new URL("./", location)) : new Request(url.origin + url.pathname);
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(key);
    const fresh = fetch(e.request).then((res) => {
      if (res.ok) c.put(key, res.clone());
      return res;
    }).catch(() => hit);
    return hit ?? fresh;
  }));
});
