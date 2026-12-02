/* إرتقِ — زر تثبيت التطبيق: يظهر أعلى الصفحة ما دام التطبيق غير مثبّت */
(() => {
  "use strict";
  const standalone = () => matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || navigator.standalone === true;
  const btns = () => document.querySelectorAll(".inst");
  const toast = (m) => { const t = document.getElementById("toast"); if (!t) return; t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 5000); };
  let dp = null;
  const upd = () => btns().forEach((b) => (b.hidden = standalone()));
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); dp = e; upd(); });
  window.addEventListener("appinstalled", () => { dp = null; btns().forEach((b) => (b.hidden = true)); toast("تم تثبيت إرتقِ على شاشتك ✓"); });
  const help = () => {
    const ua = navigator.userAgent || "";
    if (/FBAN|FBAV|Messenger|Instagram|Line\//i.test(ua)) return "أنت داخل متصفح تطبيق آخر. افتح الرابط في Chrome (قائمة ⋮ ← فتح في المتصفح) ثم اضغط «تثبيت التطبيق».";
    if (/iPhone|iPad|iPod/i.test(ua)) return "في Safari: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».";
    return "من قائمة المتصفح ⋮ اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».";
  };
  btns().forEach((b) => (b.onclick = async () => {
    if (dp) { dp.prompt(); try { await dp.userChoice; } catch (e) {} dp = null; upd(); return; }
    toast(help());
  }));
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  upd();
})();
