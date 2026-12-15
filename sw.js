/* إرتقِ — عامل خدمة بسيط: الشبكة أولاً (حتى تصل التحديثات فوراً) مع نسخة احتياطية عند انقطاع الإنترنت */
const V = "irtaqy-2.10.0";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(
    fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(V).then((ca) => ca.put(r, c)); } return res; })
      .catch(() => caches.match(r).then((x) => x || caches.match("./index.html")))
  );
});
