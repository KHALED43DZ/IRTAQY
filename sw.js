/* إرتقِ — عامل خدمة (v2.13.0): تحميل أسرع عند الزيارات اللاحقة
   - الصفحة الرئيسية: الشبكة أولاً بمهلة 3.5 ثانية ثم النسخة المحفوظة
   - ملفات التطبيق ذات ?v= : من الذاكرة مباشرة (لا تتغير ضمن الإصدار نفسه)
   - المكتبات الخارجية المثبّتة والخطوط: من الذاكرة مباشرة
   - لا نتدخل في طلبات Supabase ولا في الاتصال المباشر (WebRTC) */
const V = "irtaqy-2.13.0";
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|fonts\.gstatic\.com)\//;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const put = (r, res) => { if (res && (res.ok || res.type === "opaque")) { const c = res.clone(); caches.open(V).then((ca) => ca.put(r, c)).catch(() => {}); } return res; };
const cacheFirst = (r) => caches.match(r).then((m) => m || fetch(r).then((res) => put(r, res)));
const swr = (r) => caches.match(r).then((m) => { const f = fetch(r).then((res) => put(r, res)).catch(() => m); return m || f; });
function netFirst(r, ms) {
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(async () => { const m = await caches.match(r); if (m && !done) { done = true; resolve(m); } }, ms);
    fetch(r.url, { cache: "no-cache" }).then((res) => { clearTimeout(t); if (!done) { done = true; resolve(put(r, res)); } else put(r, res); })
      .catch(async () => { clearTimeout(t); const m = (await caches.match(r)) || (await caches.match("./index.html")); if (!done) { done = true; resolve(m || Response.error()); } });
  });
}
self.addEventListener("fetch", (e) => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    if (r.mode === "navigate" || u.pathname.endsWith("/") || u.pathname.endsWith("index.html")) return e.respondWith(netFirst(r, 3500));
    if (u.searchParams.has("v")) return e.respondWith(cacheFirst(r));
    return e.respondWith(swr(r));
  }
  if (CDN.test(r.url)) return e.respondWith(cacheFirst(r));
  if (u.hostname === "fonts.googleapis.com") return e.respondWith(swr(r));
});
