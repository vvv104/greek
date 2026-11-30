// Сначала сеть (чтобы новые конспекты появлялись сразу), без интернета — сохранённая копия
const CACHE = "greek";
const FILES = ["./", "style.css", "manifest.webmanifest", "icon-192.png", "icon-512.png",
  "js/app.js", "js/core.js", "js/grammar.js", "js/topics2.js",
  ...["words", "master", "proverbs", "sentences", "prayer", "nouns", "verbs", "places"].map(n => `data/${n}.txt`)];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request, { cache: "no-cache" });
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  })());
});
