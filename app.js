/* إرتقِ | IRTAQY — منطق التطبيق v1.1 (أستاذ / تلميذ) عبر WebRTC بواسطة PeerJS */
(() => {
  "use strict";
  const C = window.IRTAQY_CONFIG;
  const $ = (s) => document.querySelector(s);
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    kids.flat().forEach((c) => { if (c != null) e.append(c.nodeType ? c : document.createTextNode(c)); });
    return e;
  };

  const S = {
    role: null, name: "", code: "", peer: null, board: null, local: null, quality: "low", facing: "user",
    students: new Map(),      // عند الأستاذ: peerId -> {conn,name,sid,mic,cam,hand}
    conn: null, roster: [], sid: "", attempts: 0, pingT: null,
    outCalls: new Map(), inCalls: new Map(), tiles: new Map(),
    hand: false, ended: false, wake: null, mirrorOn: true, tMirror: false, calcState: null,
    qz: { items: [], timer: 20, i: -1, live: false, closed: false, revealed: false, ans: {}, score: {}, shown: 0, tmr: null, advT: null, pub: null, names: {}, cols: {}, results: null, pubIds: new Set() }, qv: null, quizPerm: false, qzSum: null, qvT: null, qresList: null
  };
  const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  let tab = "chat", unread = 0;

  /* ---------- أدوات عامة ---------- */
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3200);
  }
  function homeErr(msg) { const e = $("#homeErr"); e.textContent = msg || ""; e.hidden = !msg; }
  function busy(on) { $("#btnTeacher").disabled = on; $("#btnStudent").disabled = on; }
  function show(id) { document.querySelectorAll(".screen").forEach((e) => (e.hidden = e.id !== id)); }
  const peerOpts = () => ({ config: { iceServers: [...C.ICE_SERVERS, ...(C.CUSTOM_ICE_SERVERS || [])] }, debug: 0 });
  function genCode() {
    const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    return [...crypto.getRandomValues(new Uint8Array(6))].map((n) => a[n % a.length]).join("");
  }
  async function keepAwake() {
    try { if ("wakeLock" in navigator) S.wake = await navigator.wakeLock.request("screen"); } catch (e) {}
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.role) keepAwake(); });
  function safePlay(v) {
    const p = v.play();
    if (p && p.catch) p.catch(() => { v.muted = true; v.play().catch(() => {}); S.needUnmute = true; $("#tapPlay").hidden = false; });   // يبدأ صامتاً ثم يُفعَّل الصوت بأول لمسة
  }
  function unmuteAll() {
    document.querySelectorAll("#room video").forEach((v) => { if ((S.role === "teacher" && v.id === "mainVideo") || v.dataset.self) return; v.muted = false; v.play().catch(() => {}); });
    $("#tapPlay").hidden = true; S.needUnmute = false;
  }
  document.addEventListener("pointerdown", () => { if (S.needUnmute) unmuteAll(); }, true);
  function setStatus(level) { const s = $("#status"); s.classList.toggle("ok", level === "ok"); s.classList.toggle("warn", level === "warn"); }
  /* ---------- الخطة: مجانية (تلميذ واحد + تجربة) / مدفوعة ---------- */
  const planLeft = () => (!S.plan || S.plan.premium ? Infinity : Math.max(0, S.plan.total - S.plan.used));
  const premOK = () => planLeft() > 0;
  const fmtT = (s) => Math.floor(s / 3600) + " س " + Math.floor((s % 3600) / 60) + " د";
  function showUpgrade(kind, name) {
    const guest = S.plan && S.plan.guest, add = guest ? " أنشئ حساباً ثم فعّل النسخة المدفوعة." : "";
    $("#upText").textContent = (kind === "limit" ? "حاول «" + name + "» الانضمام، لكن النسخة المجانية تتّسع لتلميذ واحد في الحصة. لإضافة المزيد فعّل النسخة المدفوعة."
      : kind === "trial" ? "انتهت فترة التجربة. الميزات التفاعلية للتلاميذ (الرسم والكتابة والأسئلة السريعة) ضمن النسخة المدفوعة."
      : kind === "quiz" ? "الأسئلة السريعة ضمن النسخة المدفوعة."
      : "رسم التلاميذ وكتابتهم على السبورة ضمن النسخة المدفوعة.") + add;
    $("#upModal").hidden = false;
  }
  function needPrem(kind) { if (premOK()) return false; showUpgrade(kind); return true; }
  function planNote() {
    const t = !S.plan ? "" : S.plan.premium ? "✓ النسخة المدفوعة"
      : planLeft() > 0 ? "نسخة مجانية · تجربة الميزات التفاعلية للتلاميذ: متبقي " + fmtT(planLeft())
      : "نسخة مجانية · انتهت التجربة 🔒 (الميزات التفاعلية ضمن المدفوعة)";
    return h("p", { class: "note", text: t });
  }
  function onTrialEnd() {
    S.students.forEach((st) => {
      if (st.draw || st.quiz) { st.draw = false; st.quiz = false; try { st.conn.send(permMsg(st)); } catch (e) {} }
      if (st.ask) { try { st.conn.send({ t: "ask", box: st.ask, on: false }); } catch (e) {} st.ask = null; }
    });
    qzStop(); closeAsk(); broadcastRoster(); renderPeople(); renderBar(); showUpgrade("trial");
  }
  function planTick() {
    if (S.role !== "teacher" || !S.plan || S.plan.premium || S.students.size < 1 || planLeft() <= 0) return;
    S.plan.used += 30; S.pend = (S.pend || 0) + 30;
    if (S.plan.guest) lsSet("irtaqy_trial", S.plan.used);
    else if (S.pend >= 60 && S.plan.report) { const sec = S.pend; S.pend = 0; S.plan.report(sec).then((t) => { if (typeof t === "number" && t > S.plan.used - 120) S.plan.used = Math.max(S.plan.used, t); }).catch(() => {}); }
    renderPeople(); if (planLeft() <= 0) onTrialEnd();
  }

  /* ---------- الحفظ التلقائي للحصة (الأستاذ) ---------- */
  const DB = {
    open() { return new Promise((res, rej) => { const r = indexedDB.open("irtaqy", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
    async get(k) { try { const db = await this.open(); return await new Promise((res) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; } },
    async set(k, v) { try { const db = await this.open(); await new Promise((res) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = res; t.onerror = res; }); } catch (e) {} },
    async del(k) { try { const db = await this.open(); await new Promise((res) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").delete(k); t.oncomplete = res; t.onerror = res; }); } catch (e) {} }
  };
  function saveNow() {
    if (S.role !== "teacher" || !S.board || S.ended || !S.saveKey) return;
    DB.set(S.saveKey, { t: Date.now(), code: S.code, name: S.name, state: S.board.serialize() });
  }
  function scheduleSave() { clearTimeout(S.saveT); S.saveT = setTimeout(saveNow, 1500); }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveNow(); });
  window.addEventListener("pagehide", saveNow);
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

  function cleanup(url) {
    S.ended = true; clearInterval(S.pingT); clearInterval(S.planT);
    try { S.local && S.local.getTracks().forEach((t) => t.stop()); } catch (e) {}
    try { S.peer && S.peer.destroy(); } catch (e) {}
    try { S.wake && S.wake.release(); } catch (e) {}
    location.href = url || location.pathname;
  }

  /* ---------- الدردشة والتبويبات ---------- */
  function setTab(t) {
    tab = t;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("sel", b.dataset.tab === t));
    $("#panelChat").hidden = t !== "chat"; $("#panelPeople").hidden = t !== "people"; $("#panelAnswers").hidden = t !== "answers";
    if (t === "chat") { unread = 0; $("#badge").hidden = true; }
  }
  function addChat(m, isSys) {
    const box = $("#chatLog");
    box.append(isSys ? h("div", { class: "sys", text: m }) : h("div", { class: "msg" }, h("b", { text: m.name + ": " }), h("span", { text: m.text })));
    box.scrollTop = box.scrollHeight;
    if (!isSys && tab !== "chat") { unread++; const b = $("#badge"); b.textContent = unread; b.hidden = false; }
  }
  const sys = (t) => addChat(t, true);
  function broadcast(m, except) { S.students.forEach((st, id) => { if (id === except) return; try { if (st.conn.open) st.conn.send(m); } catch (e) {} }); }
  const sendT = (m) => { try { S.conn && S.conn.open && S.conn.send(m); } catch (e) {} };
  const SCOL = ["#2563EB", "#16A34A", "#EA580C", "#7C3AED", "#DB2777", "#0891B2", "#CA8A04", "#DC2626"];
  function renderLegend(list) {
    const box = $("#legend"); if (!box) return; box.replaceChildren();
    (list || []).forEach((r) => {
      const col = /^#[0-9a-fA-F]{6}$/.test(r.color) ? r.color : "#2563EB";
      box.append(h("span", { class: "lg" }, "✍️ ", h("b", { style: "color:" + col, text: String(r.name || "").slice(0, 30) })));
    });
  }
  const legendFrom = (list) => renderLegend((list || []).filter((r) => r.draw));
  const num = (v) => { v = Number(v); return isFinite(v) ? Math.min(1, Math.max(0, v)) : null; };

  /* ---------- مقاطع المشاركين ---------- */
  function nameOf(id) {
    if (id === "__me") return "أنت";
    if (S.role === "teacher") { const s = S.students.get(id); return s ? s.name : "مشارك"; }
    const r = S.roster.find((x) => x.id === id); return r ? r.name : "مشارك";
  }
  function addTile(id, stream) {
    let t = S.tiles.get(id);
    if (!t) {
      t = h("div", { class: "tile" }, h("video", { autoplay: "", playsinline: "" }), h("span", { text: nameOf(id) }));
      S.tiles.set(id, t); $("#tiles").append(t);
    }
    t.classList.toggle("audio", stream.getVideoTracks().length === 0);
    const v = t.querySelector("video"); if (id === "__me") { v.muted = true; v.dataset.self = "1"; } v.srcObject = stream; safePlay(v);
  }
  function removeTile(id) { const t = S.tiles.get(id); if (t) { t.remove(); S.tiles.delete(id); } }
  function clearTiles() { [...S.tiles.keys()].forEach(removeTile); }

  /* ---------- مكالمات واردة ---------- */
  function onIncomingCall(call) {
    const kind = call.metadata && call.metadata.kind;
    call.answer(); S.inCalls.set(call.peer, call);
    call.on("stream", (s) => {
      if (kind === "teacher") {
        const v = $("#mainVideo"); v.muted = false; v.srcObject = s; safePlay(v);
        $("#pip").classList.toggle("novid", s.getVideoTracks().length === 0);
        $("#pipLabel").textContent = "الأستاذ";
      } else addTile(call.peer, s);
    });
    const end = () => { if (kind !== "teacher") removeTile(call.peer); };
    call.on("close", end); call.on("error", end);
  }

  /* ---------- الصفحات والصور والحفظ ---------- */
  /* ---------- نافذة كاميرا الأستاذ: سحب وتغيير حجم (للأستاذ فقط) ويتبعها التلاميذ ---------- */
  function applyPip(o) {
    const el = $("#pip"); if (!el) return;
    S.pipLayout = o || null;
    if (!o) { ["left", "top", "width", "right", "bottom", "maxWidth"].forEach((k) => (el.style[k] = "")); return; }
    el.style.right = "auto"; el.style.bottom = "auto"; el.style.maxWidth = "none";
    el.style.left = o.l * 100 + "%"; el.style.top = o.t * 100 + "%"; el.style.width = o.w * 100 + "%";
  }
  function sendPip() {
    if (S.pipT) return;
    S.pipT = setTimeout(() => { S.pipT = null; const o = S.pipLayout; broadcast({ t: "pip", p: o ? { l: +o.l.toFixed(4), t: +o.t.toFixed(4), w: +o.w.toFixed(4) } : null }); }, 60);
  }
  function initPipDrag() {
    const pip = $("#pip"), st = $("#stage"), hdl = $("#pipH"); let mode = null, d = null;
    const cur = () => { const r = st.getBoundingClientRect(), p = pip.getBoundingClientRect(); return { l: (p.left - r.left) / r.width, t: (p.top - r.top) / r.height, w: p.width / r.width }; };
    const put = (o) => {
      const r = st.getBoundingClientRect(), k = (r.width * 0.75) / r.height;   // الارتفاع = العرض × 0.75 (نسبة 4:3)
      o.w = Math.min(0.6, Math.max(0.12, o.w));
      if (mode === "resize") o.w = Math.min(o.w, 1 - o.l, (1 - o.t) / k);
      const hh = o.w * k; o.l = Math.min(1 - o.w, Math.max(0, o.l)); o.t = Math.min(1 - hh, Math.max(0, o.t));
      applyPip(o); sendPip(); lsSet("irtaqy_pip", o);
    };
    pip.addEventListener("pointerdown", (e) => {
      if (S.role !== "teacher") return; e.preventDefault(); pip.setPointerCapture(e.pointerId);
      mode = e.target === hdl ? "resize" : "move"; d = { x: e.clientX, y: e.clientY, c: cur(), r: st.getBoundingClientRect() };
    });
    pip.addEventListener("pointermove", (e) => {
      if (!mode) return; const dx = (e.clientX - d.x) / d.r.width, dy = (e.clientY - d.y) / d.r.height;
      put(mode === "move" ? { l: d.c.l + dx, t: d.c.t + dy, w: d.c.w } : { l: d.c.l, t: d.c.t, w: d.c.w + dx });
    });
    const end = () => { mode = null; }; pip.addEventListener("pointerup", end); pip.addEventListener("pointercancel", end);
  }
  /* ---------- عكس صورة الكاميرا الأمامية (كالمرآة) ---------- */
  const effMirror = () => S.mirrorOn && S.facing === "user";
  function applyMirror() { const v = $("#mainVideo"); if (v) v.classList.toggle("mirror", S.role === "teacher" ? effMirror() : !!S.tMirror); }
  /* ---------- الآلة الحاسبة ---------- */
  function showCalcShow(x, r) { const e = $("#calcShow"); e.hidden = false; $("#csX").textContent = x; $("#csR").textContent = r ? "= " + r : ""; }
  function hideCalcShow() { $("#calcShow").hidden = true; }
  const calc = new IrtaqyCalc({
    host: $("#layout"),
    onShow: (x, r) => { if (S.role !== "teacher") return; S.calcState = { x, r }; showCalcShow(x, r); broadcast({ t: "calc", x, r }); },
    onClose: () => { if (S.role !== "teacher") return; S.calcState = null; hideCalcShow(); broadcast({ t: "calc", off: 1 }); }
  });
  function updatePageUI() {
    const b = S.board; if (!b) return;
    $("#pageChip").textContent = (b.pi + 1) + "/" + b.pages.length;
    if (T.pop === "pages") refreshPop();
    if (S.role === "teacher") {
      if (S.ask && !b.page.boxes.some((x) => x.id === S.ask.box)) closeAsk();
      renderBar();   // لتحديث تعطيل/تفعيل زرّي السابقة والتالية
    } else if (S.askBox && !b.page.boxes.some((x) => x.id === S.askBox)) { S.askBox = null; showAns(null); }
  }
  function fileToJpeg(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => {
        const k = Math.min(1, 1280 / Math.max(im.width, im.height));
        const c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.72));
      };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error("img")); };
      im.src = url;
    });
  }
  async function pickImages(files) {
    const all = [...(files || [])].filter((f) => /^image\//.test(f.type)), list = all.slice(0, 10);
    if (!list.length) return toast("اختر صوراً فقط");
    if (all.length > 10) toast("تُضاف أول 10 صور فقط");
    const B = S.board, first = B.pages.length; let n = 0;
    for (const f of list) {
      try { const data = await fileToJpeg(f); B.addPage(); B.setBg(data); n++; toast("جارٍ الإضافة: " + n + " من " + list.length); }
      catch (e) { toast("تعذرت قراءة إحدى الصور"); }
      await new Promise((r) => setTimeout(r, 60));
    }
    if (n) { B.go(first); toast("أُضيفت " + n + " صورة، كل واحدة في صفحة"); }
  }
  function saveImage() {
    if (!S.board) return;
    S.board.toBlob(async (blob) => {
      if (!blob) return toast("تعذر إنشاء الصورة");
      const name = "IRTAQY-" + S.code + "-p" + (S.board.pi + 1) + ".png";
      const file = new File([blob], name, { type: "image/png" });
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; } }
      catch (e) { if (e.name === "AbortError") return; }
      const a = h("a", { href: URL.createObjectURL(blob), download: name });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
  }

  /* ---------- شريط الأدوات والقوائم المنبثقة ---------- */
  const IC = {
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
    eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 015.5 5.5v0a5.5 5.5 0 01-5.5 5.5H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 004 14.5v0A5.5 5.5 0 009.5 20H13"/>',
    size: '<path d="M4 6h16" stroke-width="1.5"/><path d="M4 12h16" stroke-width="3"/><path d="M4 19h16" stroke-width="5"/>',
    zoom: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6M8 11h6"/>',
    pages: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6"/>',
    smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    expand: '<path d="M8 3H5a2 2 0 00-2 2v3M21 8V5a2 2 0 00-2-2h-3M3 16v3a2 2 0 002 2h3M16 21h3a2 2 0 002-2v-3"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    mic: '<path d="M12 2a3 3 0 00-3 3v7a3 3 0 006 0V5a3 3 0 00-3-3z"/><path d="M19 10v2a7 7 0 01-14 0v-2M12 19v3"/>',
    chat: '<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>',
    save: '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    hand: '<path d="M18 11V6a2 2 0 00-2-2 2 2 0 00-2 2"/><path d="M14 10V4a2 2 0 00-2-2 2 2 0 00-2 2v2"/><path d="M10 10.5V6a2 2 0 00-2-2 2 2 0 00-2 2v8"/><path d="M18 8a2 2 0 114 0v6a8 8 0 01-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 012.83-2.82L7 15"/>',
    stick: '<path d="M5 19 18 6" stroke-width="4.5"/><path d="M18 6l2-2" stroke-width="2"/>',
    prev: '<path d="m9 18 6-6-6-6"/>',
    next: '<path d="m15 18-6-6 6-6"/>',
    box: '<rect x="3" y="6" width="18" height="12" rx="2" stroke-dasharray="3 2"/>',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    quiz: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 015.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    users: '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8"/>'
  };
  const svg = (n) => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + "</svg>";
  const T = { color: "#111827", width: 14, eraser: false, pop: null };
  const COLORS = ["#111827", "#DC2626", "#2563EB", "#16A34A", "#EA580C", "#7C3AED", "#EAB308", "#0891B2"];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const isFull = () => $("#layout").classList.contains("full");
  const isVertical = () => isFull() && window.matchMedia("(orientation: landscape)").matches;
  const micOn = () => !!(S.local && S.local.getAudioTracks().length && S.local.getAudioTracks()[0].enabled);
  const camOn = () => !!(S.local && S.local.getVideoTracks().length && S.local.getVideoTracks()[0].enabled);
  function applyTool() { if (S.board) S.board.setTool(T.eraser ? "erase" : T.color, T.eraser ? Math.max(34, T.width * 3) : T.width); }
  function ib(icon, label, fn, o = {}) {
    const b = h("button", { class: "ib" + (o.on ? " on" : "") + (o.bad ? " bad" : ""), title: label, "aria-label": label });
    b.innerHTML = o.html || svg(icon);
    if (o.pop) b.dataset.pop = o.pop;
    if (o.dis) b.disabled = true;
    b.addEventListener("click", () => fn(b));
    return b;
  }
  function toggleTrack(kind) {
    if (!S.local) return;
    const tr = kind === "audio" ? S.local.getAudioTracks() : S.local.getVideoTracks();
    if (!tr.length) return toast("غير متاح");
    const v = !tr[0].enabled; tr.forEach((t) => (t.enabled = v)); renderBar();
  }
  function toggleHand() {
    S.hand = !S.hand; try { S.conn.send({ t: "hand", on: S.hand }); } catch (e) {}
    renderBar(); toast(S.hand ? "رفعت يدك ✋" : "أنزلت يدك");
  }
  function toggleSide(t) {
    closePop(); const L = $("#layout");
    if (isFull()) { const open = L.classList.contains("chat") && tab === t; L.classList.toggle("chat", !open); setTab(t); }
    else { setTab(t); $(".side").scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  }
  function renderBar() {
    const bar = $("#tools"); if (!bar || !S.board) return; bar.replaceChildren();
    const B = S.board, row1 = [], row2 = [];
    const fsb = ib(isFull() ? "x" : "expand", isFull() ? "خروج من ملء الشاشة" : "ملء الشاشة", toggleFs);
    const grp = (...btns) => h("div", { class: "tgrp" }, ...btns);
    if (S.role === "teacher") {
      const hasMic = S.local && S.local.getAudioTracks().length;
      row1.push(
        grp(ib("pen", "قلم للكتابة", () => { T.eraser = false; applyTool(); B.setMode("draw"); renderBar(); }, { on: B.mode === "draw" && !T.eraser }),
          ib("hand", "تحريك السبورة فقط", () => { B.setMode("pan"); renderBar(); }, { on: B.mode === "pan" }),
          ib("stick", "العصا", () => { B.setMode("stick"); renderBar(); }, { on: B.mode === "stick" }),
          ib("box", "خانة كتابة", () => { if (B.mode === "box") openPop("box"); else { B.setMode("box"); renderBar(); toast("اسحب على السبورة لرسم خانة"); } }, { on: B.mode === "box", pop: "box" })),
        grp(ib("prev", "الصفحة السابقة", () => B.go(B.pi - 1), { dis: B.pi === 0 }),
          ib("next", "الصفحة التالية", () => B.go(B.pi + 1), { dis: B.pi >= B.pages.length - 1 })));
      row2.push(
        ib("", "اللون", (b) => openPop("color", b), { pop: "color", html: '<span class="dot" style="background:' + T.color + '"></span>' }),
        ib("size", "سمك الخط", (b) => openPop("size", b), { pop: "size" }),
        ib("eraser", "ممحاة", () => { T.eraser = !T.eraser; if (T.eraser) B.setMode("draw"); applyTool(); renderBar(); }, { on: B.mode === "draw" && T.eraser }),
        ib("undo", "تراجع", () => B.undo()),
        ib("redo", "إعادة", () => B.redo()),
        ib("zoom", "تكبير وتحريك", (b) => openPop("zoom", b), { pop: "zoom", on: B.vk > 1 }),
        ib("pages", "صفحات وصورة خلفية", (b) => openPop("pages", b), { pop: "pages" }),
        B.page.boxes.length > 0 && ib("keyboard", S.ask ? "إيقاف كتابة الإجابات" : "إذن للجميع بكتابة الإجابة", askAll, { on: !!S.ask, bad: !premOK() && !S.ask }),
        ib("quiz", S.qz.live ? "الأسئلة تعمل الآن" : "أسئلة سريعة (صح / خطأ)", openQz, { on: S.qz.live }),
        ib("smile", "تشجيع", (b) => openPop("react", b), { pop: "react" }),
        hasMic && ib("mic", micOn() ? "إيقاف المايك" : "تشغيل المايك", () => toggleTrack("audio"), { on: micOn(), bad: !micOn() }),
        ib("users", "التلاميذ والدردشة", () => toggleSide("people")),
        ib("more", "المزيد", (b) => openPop("more", b), { pop: "more" }),
        fsb);
    } else {
      row2.push(
        ib("", "رفع اليد", toggleHand, { html: "✋", on: S.hand }),
        S.perm && S.perm.mic && ib("mic", micOn() ? "إيقاف مايكي" : "تشغيل مايكي", () => toggleTrack("audio"), { on: micOn(), bad: !micOn() }),
        ib("chat", "الدردشة", () => toggleSide("chat")),
        ib("zoom", B.ignoreView ? "اتباع عرض الأستاذ" : "عرض كامل", () => { B.setIgnoreView(!B.ignoreView); renderBar(); toast(B.ignoreView ? "عرض كامل: بدون تكبير" : "تتبع عرض الأستاذ"); }, { on: B.ignoreView }),
        ib("save", "حفظ كصورة", saveImage),
        fsb);
    }
    [row1, row2].forEach((r) => { const d = h("div", { class: "trow" }); r.filter(Boolean).forEach((x) => d.append(x)); if (d.childElementCount) bar.append(d); });
  }
  /* ----- القوائم المنبثقة ----- */
  function closePop() { const p = $("#pop"); if (!p) return; p.hidden = true; p.replaceChildren(); T.pop = null; }
  function openPop(name) { if (T.pop === name) return closePop(); T.pop = name; refreshPop(); }
  function refreshPop() {
    if (!T.pop) return; const p = $("#pop"); p.replaceChildren(); buildPop(T.pop, p); p.hidden = false; placePop();
  }
  function placePop() {
    const btn = document.querySelector('#tools [data-pop="' + T.pop + '"]'), p = $("#pop"); if (!btn) return;
    const r = btn.getBoundingClientRect(), L = $("#layout").getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
    let left, top;
    if (isVertical()) { left = r.left - L.left - pw - 8; top = r.top - L.top + r.height / 2 - ph / 2; }
    else { top = r.top - L.top - ph - 8; left = r.left - L.left + r.width / 2 - pw / 2; }
    p.style.left = clamp(left, 4, Math.max(4, L.width - pw - 4)) + "px"; p.style.top = clamp(top, 4, Math.max(4, L.height - ph - 4)) + "px";
  }
  function prow(label, fn, o = {}) {
    const b = h("button", { class: "pbtn" + (o.on ? " on" : "") + (o.red ? " red" : "") }); b.textContent = label;
    if (o.dis) b.disabled = true; b.addEventListener("click", fn); return b;
  }
  function buildPop(name, p) {
    const B = S.board;
    if (name === "color") {
      const g = h("div", { class: "swgrid" });
      COLORS.forEach((c) => {
        const b = h("button", { class: "sw" + (!T.eraser && T.color === c ? " sel" : ""), "aria-label": c, style: "--c:" + c });
        b.onclick = () => { T.color = c; T.eraser = false; B.setMode("draw"); applyTool(); renderBar(); closePop(); }; g.append(b);
      });
      p.append(g, h("label", { class: "cust" }, "لون آخر", h("input", { type: "color", value: T.color, oninput: (e) => { T.color = e.target.value; T.eraser = false; applyTool(); renderBar(); } })));
    } else if (name === "size") {
      const dot = h("i"), lab = h("b", { class: "sz" });
      const upd = () => { const d = Math.max(3, T.width * 0.8); dot.style.width = dot.style.height = d + "px"; dot.style.background = T.eraser ? "#999" : T.color; lab.textContent = T.width; };
      p.append(h("div", { class: "prev" }, dot), h("div", { class: "prow" }, h("input", { type: "range", min: 2, max: 60, value: T.width, oninput: (e) => { T.width = +e.target.value; applyTool(); upd(); } }), lab));
      upd();
    } else if (name === "zoom") {
      p.append(h("div", { class: "prow" }, prow("−", () => B.zoomBy(1 / 1.4)), h("b", { class: "sz" }, "×" + B.vk.toFixed(1)), prow("＋", () => B.zoomBy(1.4))),
        prow("↺ العرض الأصلي", () => B.resetView()),
        prow("✋ وضع التحريك فقط", () => { B.setMode(B.mode === "pan" ? "draw" : "pan"); refreshPop(); renderBar(); }, { on: B.mode === "pan" }),
        h("p", { class: "note" }, "التلاميذ يشاهدون ما تكبّره مباشرة."));
    } else if (name === "pages") {
      [h("div", { class: "prow" }, prow("السابقة", () => B.go(B.pi - 1), { dis: B.pi === 0 }), h("b", { class: "sz" }, (B.pi + 1) + "/" + B.pages.length), prow("التالية", () => B.go(B.pi + 1), { dis: B.pi >= B.pages.length - 1 })),
        prow("＋ صفحة جديدة", () => B.addPage()),
        prow("🖼 إضافة صور (حتى 10، كل صورة في صفحة)", () => $("#bgFile").click()),
        B.page.bg && prow("إزالة صورة هذه الصفحة", () => B.setBg(null))].filter(Boolean).forEach((x) => p.append(x));
    } else if (name === "box") {
      p.append(prow("✍️ كتابة في الخانة المحددة", () => { const b = B.selBox && B.findBox(B.selBox); if (b) openBxEdit(b); else toast("اضغط على خانة لتحديدها"); }),
        prow("🗑 حذف الخانة المحددة", () => { if (B.selBox) { B.removeBox(B.selBox); closePop(); } else toast("اضغط على خانة لتحديدها"); }, { red: true }),
        prow("↩ مسح الإجابة من الخانة", () => { if (B.selBox) B.setAnswer(B.selBox, null); else toast("اضغط على خانة لتحديدها"); }),
        h("p", { class: "note" }, "المس مكاناً لرسم خانة، واسحبها لتحريكها، والمربع الأزرق لتغيير حجمها. انقر الخانة مرتين متتاليتين لتكتب فيها أنت."));
    } else if (name === "react") {
      p.append(h("div", { class: "prow" }, ...REACTS.map((e) => { const b = h("button", { class: "rx" }); b.textContent = e; b.onclick = () => { showReact(e); broadcast({ t: "react", e }); }; return b; })));
    } else if (name === "more") {
      const hasV = S.local && S.local.getVideoTracks().length;
      [prow(B.penOnly ? "✍ قلم فقط: مفعّل" : "✍ قلم فقط (يتجاهل اللمس)", () => { B.setPenOnly(!B.penOnly); refreshPop(); }, { on: B.penOnly }),
        hasV && prow(camOn() ? "📷 الكاميرا تعمل" : "🚫 الكاميرا متوقفة", () => { toggleTrack("video"); refreshPop(); }),
        hasV && prow(S.mirrorOn ? "↔ عكس صورتي كالمرآة: مفعّل" : "↔ عكس صورتي كالمرآة: متوقف", () => { S.mirrorOn = !S.mirrorOn; applyMirror(); broadcast({ t: "mirror", on: effMirror() }); refreshPop(); }, { on: S.mirrorOn }),
        hasV && prow("↺ إعادة نافذة كاميرتي لمكانها", () => { applyPip(null); sendPip(); lsSet("irtaqy_pip", null); closePop(); }),
        hasV && prow("🔄 قلب الكاميرا", flipCamera),
        prow("📤 دعوة التلاميذ", invite), prow("💾 حفظ الصفحة كصورة", saveImage),
        prow("🧹 مسح رسوم التلاميذ", () => { B.sClear(); closePop(); }),
        prow("🗑 مسح رسم الصفحة", () => { if (confirm("مسح رسم هذه الصفحة؟")) { B.clear(); closePop(); } }, { red: true })].filter(Boolean).forEach((x) => p.append(x));
    }
  }
  document.addEventListener("pointerdown", (e) => { if (T.pop && !e.target.closest("#pop") && !e.target.closest("#tools")) closePop(); });

  /* ----- ملء الشاشة (أفقي تلقائياً) ----- */
  function fitStage() {
    const st = $("#stage");
    if (!isFull()) { st.style.width = ""; st.style.height = ""; return; }
    const b = $("#stagebox").getBoundingClientRect(), w = Math.min(b.width, b.height * 16 / 9);
    st.style.width = w + "px"; st.style.height = (w * 9 / 16) + "px";
    if (S.board) S.board.applyView();
  }
  async function toggleFs() {
    if (isFull()) return exitFs();
    const L = $("#layout"); closePop();
    L.classList.add("full"); document.body.classList.add("nofs-scroll");
    try {
      if (L.requestFullscreen) { await L.requestFullscreen({ navigationUI: "hide" }); S.realFs = true; }
      else if (L.webkitRequestFullscreen) { L.webkitRequestFullscreen(); S.realFs = true; }
    } catch (e) {}
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock("landscape"); } catch (e) {}
    if (!S.realFs && window.innerHeight > window.innerWidth) toast("أدر هاتفك أفقياً لعرض أفضل");
    renderBar(); setTimeout(fitStage, 150);
  }
  function exitFs() {
    const L = $("#layout"); L.classList.remove("full", "chat"); document.body.classList.remove("nofs-scroll"); closePop();
    try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) {}
    try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch (e) {}
    S.realFs = false; fitStage(); renderBar();
  }
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && isFull() && S.realFs) exitFs(); else setTimeout(fitStage, 150); });
  const relayout = () => { fitStage(); if (S.board) S.board.applyView(); if (T.pop) refreshPop(); };
  window.addEventListener("resize", relayout); window.addEventListener("orientationchange", () => setTimeout(relayout, 250));

  function enterRoom() {
    if (S.board) return;   // حماية: لا تُنشأ سبورة ثانية فوق الأولى
    show("room"); document.body.dataset.role = S.role;
    $("#codeText").textContent = S.code;
    S.board = new IrtaqyBoard($("#board"), { editable: S.role === "teacher", onEvent: (m) => (S.role === "teacher" ? (broadcast(m), scheduleSave()) : sendT(m)), onChange: updatePageUI, onBoxes: () => renderBar(), onBoxEdit: (b) => openBxEdit(b), onView: () => { if (T.pop === "zoom") refreshPop(); } });
    if (S.role === "teacher") {
      { const pl = lsGet("irtaqy_pip"); if (pl && pl.w) applyPip(pl); }
      applyTool(); setTab("people"); clearInterval(S.planT); S.planT = setInterval(planTick, 30000);
      if (S.restore) { S.board.load(S.restore.state); S.restore = null; sys("تمت استعادة السبورة المحفوظة"); }
      DB.get("quiz").then((v) => { if (v && Array.isArray(v.items)) { S.qz.items = v.items.slice(0, 30); S.qz.timer = v.timer == null ? 20 : v.timer; } });
      const v = $("#mainVideo"); v.muted = true;
      if (S.local && S.local.getTracks().length) { v.srcObject = S.local; safePlay(v); }
      $("#pip").classList.toggle("novid", !(S.local && S.local.getVideoTracks().length));
      $("#pipLabel").textContent = "أنت"; applyMirror();
      sys("الحصة جاهزة. شارك الرمز " + S.code + " مع تلاميذك.");
    } else { setTab("chat"); }
    updatePageUI(); renderBar(); renderPeople(); keepAwake(); window.scrollTo(0, 0);
  }

  /* ---------- قائمة التلاميذ ---------- */
  function renderPeople() {
    const box = $("#studentList"); box.replaceChildren();
    if (S.role === "teacher") {
      $("#count").textContent = S.students.size; legendFrom(rosterList()); box.append(planNote());
      if (!S.students.size) { box.append(h("p", { class: "muted", text: "لا يوجد تلاميذ بعد. أرسل لهم رمز الحصة." })); return; }
      [...S.students.entries()].sort((a, b) => b[1].hand - a[1].hand).forEach(([id, st]) => {
        box.append(h("div", { class: "row" + (st.hand ? " hand" : "") },
          h("span", { class: "nm", text: (st.hand ? "✋ " : "") + st.name }),
          h("button", { class: "chip" + (st.mic ? " on" : ""), title: "المايك", onclick: () => setPerm(id, "mic"), text: "🎤" }),
          h("button", { class: "chip" + (st.cam ? " on" : ""), title: "الكاميرا", onclick: () => setPerm(id, "cam"), text: "📷" }),
          h("button", { class: "chip" + (st.draw ? " on" : ""), title: "الرسم على السبورة", onclick: () => setPerm(id, "draw"), text: premOK() ? "✏️" : "🔒" }),
          h("button", { class: "chip" + (st.ask ? " on" : ""), title: "كتابة إجابة في الخانة", onclick: () => askStudent(id), text: premOK() ? "⌨️" : "🔒" }),
          h("button", { class: "chip" + (st.quiz ? " on" : ""), title: "الإجابة على الأسئلة السريعة", onclick: () => setPerm(id, "quiz"), text: premOK() ? "✅" : "🔒" }),
          h("button", { class: "chip danger", title: "إخراج", onclick: () => kick(id), text: "✕" })));
      });
    } else {
      $("#count").textContent = S.roster.length;
      if (!S.roster.length) box.append(h("p", { class: "muted", text: "أنت وحدك مع الأستاذ حالياً." }));
      S.roster.forEach((r) => box.append(h("div", { class: "row" }, h("span", { class: "nm", text: r.name }))));
    }
  }
  function rosterList() { return [...S.students.entries()].map(([id, s]) => ({ id, name: s.name, draw: !!s.draw, color: s.color })); }
  function broadcastRoster() { broadcast({ t: "roster", list: rosterList() }); }
  function setPerm(id, key) {
    const st = S.students.get(id); if (!st) return;
    if ((key === "draw" || key === "quiz") && !st[key] && needPrem(key === "quiz" ? "quiz" : "draw")) return;
    st[key] = !st[key]; if (st.mic || st.cam || st.draw || st.quiz) st.hand = false;
    if (key === "draw" && !st.draw && S.board) S.board.sEnd(id);
    try { st.conn.send(permMsg(st)); } catch (e) {}
    broadcastRoster();
    renderPeople();
  }
  function kick(id) {
    const st = S.students.get(id); if (!st) return;
    if (!confirm("إخراج " + st.name + " من الحصة؟")) return;
    try { st.conn.send({ t: "kick" }); } catch (e) {}
    setTimeout(() => { try { st.conn.close(); } catch (e) {} }, 300);
    dropStudent(id);
  }
  function dropStudent(id, silent) {
    const st = S.students.get(id); if (!st) return;
    S.students.delete(id);
    [S.outCalls, S.inCalls].forEach((m) => { try { m.get(id) && m.get(id).close(); } catch (e) {} m.delete(id); });
    removeTile(id); if (S.board) S.board.sEnd(id); broadcastRoster(); renderPeople(); if (S.qz && S.qz.live) { qzInfo(); qzCheck(); }
    if (!silent) sys(st.name + " غادر الحصة");
  }

  /* ================== الأستاذ ================== */
  async function startTeacher() {
    const name = $("#tName").value.trim();
    if (!name) return homeErr("اكتب اسمك أولاً.");
    if (!navigator.mediaDevices || !window.Peer) return homeErr("المتصفح لا يدعم الاتصال المباشر أو أن الإنترنت غير متاح لتحميل المكتبات.");
    homeErr(""); busy(true);
    S.role = "teacher"; S.name = name; lsSet("irtaqy_n", name); S.pend = 0;
    S.plan = S.fixed && S.fixed.plan ? S.fixed.plan : { premium: false, guest: !S.fixed, used: S.fixed ? 0 : lsGet("irtaqy_trial") || 0, total: S.fixed ? 14400 : 1800 };
    S.saveKey = S.fixed ? "room:" + S.fixed.code : "guest"; S.rtry = 0; S.restore = null;
    const saved = await DB.get(S.saveKey);
    const has = (st) => st && st.pages && (st.pages.length > 1 || st.pages.some((p) => (p.strokes && p.strokes.length) || p.bg || (p.boxes && p.boxes.length) || (p.ss && p.ss.length)));
    if (saved && Date.now() - saved.t < 6 * 3600e3 && has(saved.state)) {
      if (confirm("وُجدت سبورة محفوظة من حصة لم تُنهَ (قبل " + Math.max(1, Math.round((Date.now() - saved.t) / 60000)) + " دقيقة). هل تريد استعادتها؟")) S.restore = saved; else DB.del(S.saveKey);
    }
    const q = S.quality = $("#tQuality").value; let stream = null;
    if (q !== "audio") {
      const Q = C.QUALITY[q];
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: Q.width }, height: { ideal: Q.height }, frameRate: { ideal: Q.frameRate }, facingMode: "user" }, audio: AUDIO });
      } catch (e) {}
    }
    if (!stream) { try { stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO }); } catch (e) {} }
    if (!stream) toast("لم يتم تشغيل المايك أو الكاميرا. ستكون الحصة سبورة فقط.");
    S.local = stream;
    openTeacherPeer(0);
  }
  function openTeacherPeer(tries) {
    S.code = S.fixed ? S.fixed.code : (S.restore && S.restore.code && S.rtry < 4 ? S.restore.code : genCode());
    const peer = new Peer((S.fixed ? "irtaqy-r-" : C.ID_PREFIX) + S.code, peerOpts());
    S.peer = peer;
    peer.on("open", () => { setStatus("ok"); if (!S.board) enterRoom(); });
    peer.on("connection", onStudentConn);
    peer.on("call", onIncomingCall);
    peer.on("disconnected", () => { setStatus("bad"); try { peer.reconnect(); } catch (e) {} });
    peer.on("error", (err) => {
      if (err.type === "unavailable-id" && $("#room").hidden && (S.fixed || (S.restore && S.restore.code)) && S.rtry < 4) {
        S.rtry++; try { peer.destroy(); } catch (e) {} if (S.rtry === 1) toast("جارٍ استعادة غرفتك…");
        return setTimeout(() => openTeacherPeer(tries), 3000);
      }
      if (S.fixed && $("#room").hidden) { try { peer.destroy(); } catch (e) {} S.fixed = null; show("dash"); return toast(err.type === "unavailable-id" ? "غرفتك مفتوحة في جهاز أو نافذة أخرى." : "تعذر الاتصال بالخادم (" + err.type + ")."); }
      if (err.type === "unavailable-id" && tries < 5) { peer.destroy(); return openTeacherPeer(tries + 1); }
      if ($("#room").hidden) { busy(false); homeErr("تعذر الاتصال بالخادم (" + err.type + "). تحقق من الإنترنت وأعد المحاولة."); }
      else toast("مشكلة في الاتصال: " + err.type);
    });
  }
  function onStudentConn(conn) {
    const onData = (m) => {
      if (!m || typeof m !== "object") return;
      const now = Date.now(), rl = (conn._rl = conn._rl || { t: now, n: 0 });   // حماية من إغراق الرسائل
      if (now - rl.t > 1000) { rl.t = now; rl.n = 0; }
      if (++rl.n > 150) return;
      if (m.t === "ping") { try { conn.send({ t: "pong", ts: m.ts }); } catch (e) {} return; }
      const st = S.students.get(conn.peer);
      if (m.t === "hello") {
        if (S.fixed && !m._ok) {
          Promise.resolve(S.fixed.verify(m.ticket)).catch(() => null).then((nm) => {
            if (nm) onData({ ...m, _ok: true, name: nm });
            else { try { conn.send({ t: "denied" }); } catch (e) {} setTimeout(() => conn.close(), 400); }
          });
          return;
        }
        const sid = String(m.sid || conn.peer);
        for (const [id, s] of [...S.students]) if (s.sid === sid && id !== conn.peer) { try { s.conn.close(); } catch (e) {} dropStudent(id, true); }
        const maxS = S.plan && !S.plan.premium ? 1 : C.MAX_STUDENTS;
        if (S.students.size >= maxS) {
          try { conn.send({ t: "full", free: maxS === 1 }); } catch (e) {}
          if (maxS === 1) showUpgrade("limit", String(m.name || "تلميذ").slice(0, 30));
          setTimeout(() => conn.close(), 500); return;
        }
        const name = String(m.name || "تلميذ").slice(0, 30);
        S.students.set(conn.peer, { conn, name, sid, mic: false, cam: false, hand: false, draw: false, quiz: false, ask: null, done: false, color: SCOL[S.students.size % SCOL.length] });
        conn.send({ t: "welcome", teacher: S.name, state: S.board.serialize(), roster: rosterList(), mirror: effMirror(), calc: S.calcState, qv: S.qz.live && S.qv ? { i: S.qv.i, n: S.qv.n, q: S.qv.q, left: S.qv.left, closed: !!S.qv.closed } : null, pip: S.pipLayout, qres: S.qz.results && S.qz.pubIds.size ? S.qz.results.filter((r) => S.qz.pubIds.has(r.id)).map((r) => ({ n: r.n, c: r.c, s: r.s, m: r.m })) : null });
        if (S.local && S.local.getTracks().length) {
          S.outCalls.set(conn.peer, S.peer.call(conn.peer, S.local, { metadata: { kind: "teacher" } }));
        }
        broadcastRoster(); renderPeople(); sys(name + " انضم إلى الحصة");
      } else if (!st) { return; }
      else if (m.t === "hand") { st.hand = !!m.on; renderPeople(); if (st.hand) toast("✋ " + st.name + " يرفع يده"); }
      else if (m.t === "sb" || m.t === "sm" || m.t === "se") { if (st.draw) relayDraw(conn.peer, st, m); }
      else if (m.t === "qa") {
        const z = S.qz; if (!z.live || z.closed || !st.quiz || !premOK() || Number(m.i) !== z.i || z.ans[conn.peer] !== undefined) return;
        z.ans[conn.peer] = !!m.v; try { conn.send({ t: "qack", i: z.i }); } catch (e) {} qzInfo(); qzCheck();
      }
      else if (m.t === "ans") {
        const box = String(m.box), text = String(m.text || "").trim().slice(0, 40);
        if (!premOK() || !text || st.done || !((S.ask && S.ask.box === box) || st.ask === box)) return;
        st.done = true; const ans = { id: conn.peer, box, n: st.name, c: st.color, t: text };
        if (!S.answers) S.answers = new Map(); S.answers.set(conn.peer, ans);
        try { conn.send({ t: "anslock", box }); } catch (e) {}
        if (st.ask === box) { S.board.setAnswer(box, { n: st.name, c: st.color, t: text }); st.ask = null; renderPeople(); }
        renderAnswers(); toast("وصلت إجابة " + st.name);
      }
      else if (m.t === "chat") {
        const text = String(m.text || "").slice(0, 300); if (!text) return;
        const msg = { t: "chat", name: st.name, text }; broadcast(msg); addChat(msg);
      }
    };
    conn.on("data", onData);
    conn.on("close", () => dropStudent(conn.peer));
    conn.on("error", () => dropStudent(conn.peer));
  }
  function relayDraw(id, st, m) {
    if (!premOK()) return;
    const B = S.board; let out;
    if (m.t === "sb") {
      const x = num(m.x), y = num(m.y); if (x == null || y == null) return;
      B.sBegin(id, st.name, st.color, 10, x, y); out = { t: "sb", id, n: st.name, c: st.color, w: 10, x, y };
    } else if (m.t === "sm") {
      const p = (Array.isArray(m.p) ? m.p : []).slice(0, 120).map((q) => [num(q && q[0]), num(q && q[1])]).filter((q) => q[0] != null && q[1] != null);
      if (!p.length) return; B.sExtend(id, p); out = { t: "sm", id, p };
    } else { B.sEnd(id); out = { t: "se", id }; }
    broadcast(out, id); scheduleSave();
  }
  /* ---------- أسئلة صح/خطأ ---------- */
  const QT = ["صح", "صحيح", "نعم", "true", "t", "✓"], QF = ["خطأ", "خطا", "خاطئ", "غلط", "لا", "false", "f", "✗"];
  function parseQz(text) {
    const items = []; let bad = 0;
    for (const raw of String(text).split(/\n+/)) {
      const line = raw.trim(); if (!line) continue;
      const k = Math.max(line.lastIndexOf("/"), line.lastIndexOf("|")); if (k < 1) { bad++; continue; }   // الفاصل المعتمد: /  (ويُقبل | أيضاً)
      const q = line.slice(0, k).trim().slice(0, 140), a = line.slice(k + 1).trim().toLowerCase();
      if (!q || !(QT.includes(a) || QF.includes(a))) { bad++; continue; }
      items.push({ q, a: QT.includes(a) }); if (items.length >= 30) break;
    }
    return { items, bad };
  }
  const serQz = (items) => items.map((x) => x.q + " / " + (x.a ? "صح" : "خطأ")).join("\n");
  const permMsg = (st) => ({ t: "perm", mic: st.mic, cam: st.cam, draw: st.draw, quiz: !!st.quiz, color: st.color });
  const qzParticipants = () => [...S.students.entries()].filter(([, st]) => st.quiz);
  function qvClear() { clearInterval(S.qvT); S.qvT = null; }
  function qvStartFrom(o) {
    qvClear(); S.qzSum = null; S.qresList = null; renderQres();
    S.qv = { i: o.i | 0, n: o.n | 0, q: String(o.q || "").slice(0, 200), left: Math.max(0, +o.left || 0), closed: !!o.closed, answered: false, res: null, a: null, pub: null };
    if (S.qv.left > 0 && !S.qv.closed) S.qvT = setInterval(() => {
      if (!S.qv || S.qv.closed) return qvClear();
      S.qv.left = Math.max(0, S.qv.left - 1); if (S.qv.left <= 0) { S.qv.closed = true; qvClear(); } renderQz();
    }, 1000);
    renderQz();
  }
  function renderBanner() {
    const b = $("#qzBanner"), v = S.qv; if (!b) return;
    if (!v) { b.hidden = true; return; }
    b.hidden = false; $("#qzI").textContent = "سؤال " + (v.i + 1) + " من " + v.n; $("#qzQ").textContent = v.q;
    $("#qzT").textContent = v.a != null ? "الجواب الصحيح: " + (v.a ? "✓ صح" : "✗ خطأ") : v.closed ? "انتهى الوقت" : v.left > 0 ? "⏱ " + v.left : "";
  }
  function renderQz() {
    renderBanner();
    const bar = $("#qzAns"); if (!bar) return; bar.replaceChildren();
    const v = S.qv;
    if (S.role !== "student" || !S.quizPerm || (!v && !S.qzSum)) { bar.hidden = true; return; }
    bar.hidden = false;
    if (!v) { bar.append(h("b", { text: "🏁 نتيجتك: " + S.qzSum.s + " من " + S.qzSum.n })); return; }
    if (v.res) { bar.append(h("b", { class: "qres " + v.res, text: v.res === "ok" ? "✅ إجابة صحيحة" : (v.res === "bad" ? "❌ إجابة خاطئة. الصحيح: " : "⏱ لم تُجب. الصحيح: ") + (v.a ? "صح" : "خطأ") })); return; }
    if (v.answered) { bar.append(h("b", { text: "✓ تم تسجيل إجابتك. بانتظار الكشف" })); return; }
    if (v.closed) { bar.append(h("b", { text: "انتهى الوقت" })); return; }
    bar.append(h("button", { class: "qzbtn t", onclick: () => qzAnswer(true), text: "✓ صح" }), h("button", { class: "qzbtn f", onclick: () => qzAnswer(false), text: "✗ خطأ" }),
      v.left > 0 ? h("span", { class: "qzt", text: "⏱ " + v.left }) : null);
  }
  function qzAnswer(val) { const v = S.qv; if (!v || v.answered || v.closed) return; v.answered = true; sendT({ t: "qa", i: v.i, v: val }); renderQz(); }
  function openQz() {
    closePop(); const z = S.qz;
    $("#qzText").value = serQz(z.items); $("#qzTimer").value = [0, 10, 15, 20, 30, 60].includes(z.timer) ? String(z.timer) : "20";
    $("#qzMsg").textContent = z.live ? "الأسئلة تعمل الآن. أوقفها أولاً لتعديلها." : z.items.length + " سؤالاً محفوظاً"; $("#qzModal").hidden = false;
  }
  /* ---------- كتابة الأستاذ داخل الخانة ---------- */
  function openBxEdit(b) {
    if (!b) return; S.bxEdit = b.id; closePop();
    $("#bxInput").value = b.ans ? b.ans.t : ""; $("#bxModal").hidden = false; setTimeout(() => $("#bxInput").focus(), 120);
  }
  function bxSave(clear) {
    const id = S.bxEdit, t = clear ? "" : $("#bxInput").value.trim().slice(0, 40);
    if (id && S.board) S.board.setAnswer(id, t ? { n: "", c: "#0E2A33", t } : null);
    $("#bxModal").hidden = true;
  }
  function qzSave() {
    const z = S.qz; if (z.live) { $("#qzMsg").textContent = "أوقف الأسئلة الجارية أولاً لتعديلها."; return; }
    const { items, bad } = parseQz($("#qzText").value); z.items = items; z.timer = +$("#qzTimer").value || 0;
    DB.set("quiz", { items, timer: z.timer });
    $("#qzMsg").textContent = "حُفظ " + items.length + " سؤالاً" + (bad ? " · تجاهلتُ " + bad + " سطراً غير صالح (الصيغة: سؤال / صح)" : "");
  }
  function qzInfo() {
    const z = S.qz, c = $("#qzCtl"); if (!c) return; c.hidden = !z.live; if (!z.live) return;
    const P = qzParticipants(), got = P.filter(([id]) => z.ans[id] !== undefined).length, vals = Object.values(z.ans);
    $("#qzInfo").textContent = "س" + (z.i + 1) + "/" + z.items.length + " · أجاب " + got + "/" + P.length + " · صح " + vals.filter((x) => x === true).length + " · خطأ " + vals.filter((x) => x === false).length + (S.qv && S.qv.left > 0 && !z.closed ? " · ⏱ " + S.qv.left : "");
    $("#qzNext").textContent = !z.revealed ? "كشف الجواب" : z.i + 1 >= z.items.length ? "إنهاء الأسئلة" : "التالي الآن";
  }
  function qzStart() {
    const z = S.qz; if (!z.items.length) return toast("اكتب أسئلتك أولاً");
    if (needPrem("quiz")) return;
    if (!qzParticipants().length) toast("لم تمنح أحداً إذن الإجابة بعد (✅ بجانب التلميذ أو «للجميع»)");
    z.live = true; z.i = -1; z.shown = 0; z.score = {}; z.names = {}; z.cols = {};
    if (z.results) qzResClose();
    qzNext();
  }
  function qzNext() {
    const z = S.qz; clearInterval(z.tmr); clearTimeout(z.advT); z.i++;
    if (z.i >= z.items.length) return qzStop();
    z.ans = {}; z.closed = false; z.revealed = false; z.pub = null; const it = z.items[z.i];
    S.qv = { i: z.i, n: z.items.length, q: it.q, left: z.timer, closed: false, a: null, pub: null };
    broadcast({ t: "qz", on: true, i: z.i, n: z.items.length, q: it.q, left: z.timer });
    if (z.timer > 0) z.tmr = setInterval(() => { S.qv.left--; renderBanner(); qzInfo(); if (S.qv.left <= 0) qzReveal(); }, 1000);
    renderQz(); qzInfo(); renderBar();
  }
  function qzClose() {
    const z = S.qz; if (!z.live || z.closed) return; z.closed = true; clearInterval(z.tmr);
    if (S.qv) S.qv.closed = true; broadcast({ t: "qz", i: z.i, closed: true }); renderBanner(); qzInfo();
  }
  function qzReveal() {
    const z = S.qz; if (!z.live || z.i < 0 || z.revealed) return;
    qzClose(); z.revealed = true; z.shown++; const a = z.items[z.i].a;
    S.students.forEach((st, id) => {
      let res = null;
      if (st.quiz) { const v = z.ans[id]; res = v === undefined ? "none" : v === a ? "ok" : "bad"; if (res === "ok") z.score[id] = (z.score[id] || 0) + 1; z.names[id] = st.name; z.cols[id] = st.color; }
      try { st.conn.send({ t: "qr", i: z.i, a, res }); } catch (e) {}
    });
    S.qv.a = a; renderBanner(); qzInfo();
    clearTimeout(z.advT); z.advT = setTimeout(() => { if (z.live && z.revealed) qzNext(); }, 3000);   // السؤال التالي تلقائياً
  }
  function qzCheck() {
    const z = S.qz; if (!z.live || z.revealed || z.i < 0) return;
    const P = qzParticipants(); if (P.length && P.every(([id]) => z.ans[id] !== undefined)) qzReveal();   // أجاب الجميع: اعرض الجواب مباشرة
  }
  /* ---------- النتيجة النهائية على السبورة ---------- */
  function resCard(r) {
    return h("div", { class: "qrcard", style: "border-color:" + r.c }, h("b", { style: "color:" + r.c, text: r.n }), h("span", { class: "qrs", text: r.s + " من " + r.m }));
  }
  function renderQres() {
    const box = $("#qzRes"), list = $("#qzResList"); if (!box) return; list.replaceChildren();
    if (S.role === "teacher") {
      const z = S.qz, R = z.results;
      if (!R) { box.hidden = true; return; }
      box.hidden = false;
      R.forEach((r) => { const on = z.pubIds.has(r.id);
        list.append(h("div", { class: "qrrow" }, resCard(r), h("button", { class: "btn sm " + (on ? "light" : "primary"), onclick: () => qzResShow([r.id]), text: on ? "✓ ظاهرة" : "إظهار" }))); });
    } else {
      const L = S.qresList;
      if (!L || !L.length) { box.hidden = true; return; }
      box.hidden = false; L.forEach((r) => list.append(h("div", { class: "qrrow" }, resCard(r))));
    }
  }
  function qzResShow(ids) {
    const z = S.qz; if (!z.results) return;
    (ids || z.results.map((r) => r.id)).forEach((id) => z.pubIds.add(id));
    broadcast({ t: "qres", list: z.results.filter((r) => z.pubIds.has(r.id)).map((r) => ({ n: r.n, c: r.c, s: r.s, m: r.m })) });
    renderQres();
  }
  function qzResClose() {
    const z = S.qz; z.results = null; z.pubIds = new Set(); broadcast({ t: "qres", off: 1 }); renderQres();
  }
  function qzStop() {
    const z = S.qz; if (!z.live) return; clearInterval(z.tmr); clearTimeout(z.advT); z.live = false; broadcast({ t: "qz", on: false });
    const res = Object.keys(z.names).map((id) => ({ id, n: z.names[id], c: z.cols[id], s: z.score[id] || 0, m: z.shown })).sort((a, b) => b.s - a.s);
    S.students.forEach((st, id) => { if (st.quiz) { try { st.conn.send({ t: "qs", s: z.score[id] || 0, n: z.shown }); } catch (e) {} } });
    S.qv = null; z.pub = null; renderQz(); qzInfo(); renderBar(); toast("انتهت الأسئلة");
    z.results = z.shown && res.length ? res : null; z.pubIds = new Set(); renderQres();
  }
  function qzAllow() {
    if (!S.students.size) return ($("#qzMsg").textContent = "لا يوجد تلاميذ بعد.");
    const on = ![...S.students.values()].every((st) => st.quiz);
    if (on && needPrem("quiz")) return;
    S.students.forEach((st) => { st.quiz = on; if (on) st.hand = false; try { st.conn.send(permMsg(st)); } catch (e) {} });
    renderPeople(); $("#qzMsg").textContent = on ? "سُمح لجميع التلاميذ بالإجابة ✓" : "أُلغي إذن الإجابة";
  }

  /* ---------- الإجابات المكتوبة (الأستاذ) ---------- */
  function curBox() { const B = S.board, bs = B.page.boxes; return bs.find((b) => b.id === B.selBox) || (bs.length === 1 ? bs[0] : null); }
  function askAll() {
    if (S.ask) return closeAsk();
    if (needPrem("ask")) return;
    const b = curBox(); if (!b) return toast("اضغط على خانة بأداة الخانة لتحديدها أولاً");
    S.ask = { box: b.id }; S.answers = new Map();
    S.students.forEach((st) => { st.ask = null; st.done = false; });
    S.board.setHighlight(b.id); broadcast({ t: "ask", box: b.id, on: true });
    setTab("answers"); renderAnswers(); renderPeople(); renderBar(); toast("فُتحت الكتابة لجميع التلاميذ");
  }
  function closeAsk() {
    if (!S.ask) return; broadcast({ t: "ask", box: S.ask.box, on: false });
    S.ask = null; if (S.board) S.board.setHighlight(null); renderAnswers(); renderBar();
  }
  function askStudent(id) {
    const st = S.students.get(id); if (!st) return;
    if (st.ask) { try { st.conn.send({ t: "ask", box: st.ask, on: false }); } catch (e) {} st.ask = null; renderPeople(); return; }
    if (needPrem("ask")) return;
    const b = curBox(); if (!b) return toast("اضغط على خانة بأداة الخانة لتحديدها أولاً");
    st.ask = b.id; st.done = false; if (S.answers) S.answers.delete(id);
    try { st.conn.send({ t: "ask", box: b.id, on: true }); } catch (e) {}
    renderPeople(); toast("يكتب " + st.name + " إجابته الآن");
  }
  function chooseAnswer(a) { S.board.setAnswer(a.box, { n: a.n, c: a.c, t: a.t }); renderAnswers(); }
  function renderAnswers() {
    const box = $("#answers"); if (!box || !S.board) return; box.replaceChildren();
    box.append(S.ask
      ? h("div", { class: "row" }, h("span", { class: "nm", text: "استقبال الإجابات مفتوح" }), h("button", { class: "chip wide danger", onclick: closeAsk, text: "إيقاف" }))
      : h("p", { class: "muted", text: "ارسم خانة بأداة ▭ ثم اضغط ⌨️ لمنح الإذن لجميع التلاميذ، أو ⌨️ بجانب تلميذ بعينه." }));
    [...(S.answers ? S.answers.values() : [])].forEach((a) => {
      const bx = S.board.findBox(a.box); if (!bx) return;
      const chosen = !!(bx.ans && bx.ans.n === a.n && bx.ans.t === a.t);
      box.append(h("div", { class: "row" + (chosen ? " hand" : "") }, h("b", { style: "color:" + a.c, text: a.n }), h("span", { class: "nm", text: a.t }),
        h("button", { class: "chip wide" + (chosen ? " on" : ""), onclick: () => chooseAnswer(a), text: chosen ? "✓ معروضة" : "اعرض" })));
    });
  }
  async function flipCamera() {
    if (!S.local || !S.local.getVideoTracks().length) return toast("الكاميرا غير متاحة");
    const next = S.facing === "user" ? "environment" : "user", Q = C.QUALITY[S.quality] || C.QUALITY.low;
    let ns;
    try {
      ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: next }, width: { ideal: Q.width }, height: { ideal: Q.height }, frameRate: { ideal: Q.frameRate } } });
    } catch (e) { return toast("تعذر تبديل الكاميرا"); }
    S.facing = next; applyMirror(); broadcast({ t: "mirror", on: effMirror() });
    const nt = ns.getVideoTracks()[0], old = S.local.getVideoTracks()[0];
    nt.enabled = old.enabled;
    S.outCalls.forEach((call) => {
      const sn = call.peerConnection && call.peerConnection.getSenders().find((x) => x.track && x.track.kind === "video");
      if (sn) sn.replaceTrack(nt).catch(() => {});
    });
    S.local.removeTrack(old); old.stop(); S.local.addTrack(nt);
    const v = $("#mainVideo"); v.srcObject = null; v.srcObject = S.local; safePlay(v);
  }

  /* ================== التلميذ ================== */
  function fail(msg) {
    try { S.peer && S.peer.destroy(); } catch (e) {}
    S.peer = null; S.ended = true; busy(false);
    if (S.fixedStudent) { show("dash"); toast(msg); } else { show("home"); homeErr(msg); }
  }
  function startStudent() {
    const name = $("#sName").value.trim();
    const code = $("#sCode").value.trim().toUpperCase();
    if (!name) return homeErr("اكتب اسمك أولاً.");
    if (!/^[A-Z0-9]{6}$/.test(code)) return homeErr("رمز الحصة يتكون من 6 أحرف وأرقام.");
    if (!window.Peer) return homeErr("تعذر تحميل مكتبة الاتصال. تحقق من الإنترنت.");
    homeErr(""); busy(true);
    S.role = "student"; S.name = name; S.code = code; S.ended = false; S.attempts = 0;
    if (!window.IRTAQY_APP.__acct) { S.fixedStudent = false; S.getTicket = null; }
    S.sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
    connectStudent(false);
  }
  function connectStudent(retry) {
    const old = S.peer; S.conn = null; try { old && old.destroy(); } catch (e) {}
    const peer = new Peer(undefined, peerOpts()); S.peer = peer; let ok = false;
    const giveUp = (msg) => { if (S.peer !== peer) return; retry ? lost() : fail(msg); };
    const timer = setTimeout(() => { if (!ok) giveUp("تعذر دخول الحصة. تأكد من الرمز ومن أن الأستاذ بدأ الحصة."); }, 20000);
    peer.on("open", () => {
      if (S.conn && S.conn.open) return;   // إعادة وصل الخادم فقط: الاتصال قائم
      const conn = peer.connect(tid(), { reliable: true });
      S.conn = conn;
      conn.on("open", () => {
        ok = true; clearTimeout(timer);
        Promise.resolve(S.getTicket ? S.getTicket() : null)
          .then((tk) => { conn.send({ t: "hello", name: S.name, sid: S.sid, ticket: tk }); startPing(); })
          .catch(() => fail("لا يملك حسابك اشتراكاً فعالاً مع هذا الأستاذ."));
      });
      conn.on("data", onTeacherData);
      conn.on("close", () => { if (S.conn === conn) lost(); });
    });
    peer.on("call", onIncomingCall);
    peer.on("disconnected", () => { try { peer.reconnect(); } catch (e) {} });
    peer.on("error", (err) => {
      if (ok) return; clearTimeout(timer);
      giveUp(err.type === "peer-unavailable" ? "رمز الحصة غير صحيح أو أن الأستاذ لم يبدأ الحصة بعد." : "خطأ في الاتصال (" + err.type + ").");
    });
  }
  const tid = () => (S.fixedStudent ? "irtaqy-r-" : C.ID_PREFIX) + S.code;
  function startPing() {
    clearInterval(S.pingT);
    S.pingT = setInterval(() => { try { S.conn.send({ t: "ping", ts: Date.now() }); } catch (e) {} }, 5000);
  }
  function lost() {
    if (S.ended) return;
    clearInterval(S.pingT); setStatus("bad"); $("#rtt").textContent = "";
    if (S.board && S.attempts < 4) {
      S.attempts++; toast("انقطع الاتصال، جارٍ إعادة المحاولة…");
      clearTiles(); stopLocal(); S.askBox = null; showAns(null); S.perm = null; S.draw = false; S.board.setCanDraw(false); S.quizPerm = false; qvClear(); S.qv = null; S.qzSum = null; S.qresList = null; renderQres(); renderQz(); updateNote(); renderBar();
      setTimeout(() => { if (!S.ended) connectStudent(true); }, 1500 * S.attempts);
    } else if (!S.board) { fail("تعذر الاتصال بالحصة."); }
    else if (confirm("تعذرت إعادة الاتصال بالأستاذ. هل تريد المحاولة مجدداً؟")) { S.attempts = 0; connectStudent(true); }
    else cleanup();
  }
  function onTeacherData(m) {
    if (!m || typeof m !== "object") return;
    switch (m.t) {
      case "welcome":
        S.attempts = 0; S.roster = (m.roster || []).filter((r) => r.id !== S.peer.id); legendFrom(m.roster);
        if (!S.board) enterRoom();
        S.board.load(m.state); setStatus("ok"); renderPeople();
        if (!S.fixedStudent) { lsSet("irtaqy_s", { name: S.name, code: S.code, t: Date.now() }); lsSet("irtaqy_n", S.name); }
        if (m.qv) qvStartFrom(m.qv);
        if (m.pip) applyPip({ l: Math.min(1, Math.max(0, +m.pip.l || 0)), t: Math.min(1, Math.max(0, +m.pip.t || 0)), w: Math.min(0.6, Math.max(0.12, +m.pip.w || 0.26)) });
        if (m.qres) { S.qresList = m.qres.slice(0, 30); renderQres(); }
        S.tMirror = !!m.mirror; applyMirror(); if (m.calc) showCalcShow(m.calc.x, m.calc.r); else hideCalcShow();
        S.askBox = null; showAns(null); S.hand = false; S.pm = false; S.pc = false; S.draw = false; S.board.setCanDraw(false); S.quizPerm = false; updateNote(); renderBar();
        sys("انضممت إلى حصة " + (m.teacher || "الأستاذ"));
        break;
      case "pong": {
        const ms = Date.now() - m.ts; $("#rtt").textContent = ms + "ms";
        setStatus(ms < 700 ? "ok" : "warn"); break;
      }
      case "b": case "m": case "e": case "clear": case "undo": case "page": case "addpage": case "bg": case "redo": case "view": case "stick": case "sb": case "sm": case "se": case "sclear": case "bx": case "bxdel": case "bxans":
        S.board && S.board.apply(m); break;
      case "roster":
        S.roster = (m.list || []).filter((r) => r.id !== S.peer.id); legendFrom(m.list);
        [...S.tiles.keys()].forEach((id) => { if (id !== "__me" && !S.roster.some((r) => r.id === id)) removeTile(id); });
        renderPeople(); callPeers(); break;
      case "react": showReact(m.e); break;
      case "pip": applyPip(m.p ? { l: Math.min(1, Math.max(0, +m.p.l || 0)), t: Math.min(1, Math.max(0, +m.p.t || 0)), w: Math.min(0.6, Math.max(0.12, +m.p.w || 0.26)) } : null); break;
      case "mirror": S.tMirror = !!m.on; applyMirror(); break;
      case "calc": if (m.off) hideCalcShow(); else showCalcShow(String(m.x || "").slice(0, 80), String(m.r || "").slice(0, 40)); break;
      case "ask":
        if (m.on) { S.askBox = String(m.box); S.board.setHighlight(S.askBox); showAns("ask"); }
        else { S.askBox = null; showAns(null); }
        break;
      case "anslock": S.askBox = null; S.board.setHighlight(null); showAns("done"); break;
      case "qz":
        if (m.on === false) { qvClear(); S.qv = null; renderQz(); }
        else if (m.closed) { if (S.qv && S.qv.i === m.i) S.qv.closed = true; renderQz(); }
        else qvStartFrom(m);
        break;
      case "qres":
        if (m.off) { S.qresList = null; S.qzSum = null; renderQres(); renderQz(); }
        else { S.qresList = (Array.isArray(m.list) ? m.list : []).slice(0, 30).map((x) => ({ n: String(x.n || "").slice(0, 30), c: /^#[0-9a-fA-F]{6}$/.test(x.c) ? x.c : "#2563EB", s: x.s | 0, m: x.m | 0 })); renderQres(); }
        break;
      case "qack": if (S.qv) S.qv.answered = true; renderQz(); break;
      case "qr": if (S.qv && S.qv.i === m.i) { S.qv.closed = true; S.qv.a = !!m.a; S.qv.res = m.res || null; qvClear(); } renderQz(); break;
      case "qs":
        S.qzSum = { s: m.s | 0, n: m.n | 0 }; renderQz(); toast("نتيجتك: " + (m.s | 0) + " من " + (m.n | 0)); break;
      case "perm":
        S.quizPerm = !!m.quiz; renderQz();
        setDraw(!!m.draw, m.color);
        if (!!m.mic !== !!S.pm || !!m.cam !== !!S.pc) { S.pm = !!m.mic; S.pc = !!m.cam; applyPerm(S.pm, S.pc); }
        break;
      case "chat": addChat({ name: String(m.name || ""), text: String(m.text || "") }); break;
      case "denied": fail("لا يملك حسابك اشتراكاً فعالاً مع هذا الأستاذ."); break;
      case "full": fail(m.free ? "الحصة مكتملة في النسخة المجانية. سيدعوك الأستاذ عند توفر مقعد." : "الحصة ممتلئة (الحد الأقصى " + C.MAX_STUDENTS + " تلاميذ)."); break;
      case "kick": S.ended = true; alert("تم إخراجك من الحصة من طرف الأستاذ."); cleanup(); break;
      case "end": S.ended = true; alert("أنهى الأستاذ الحصة. شكراً لك."); cleanup(); break;
    }
  }
  function updateNote() {
    const n = $("#permNote"), parts = [];
    if (S.perm && S.perm.mic) parts.push("🎤"); if (S.perm && S.perm.cam) parts.push("📷"); if (S.draw) parts.push("✏️"); if (S.quizPerm) parts.push("✅");
    n.hidden = !parts.length; if (parts.length) n.textContent = "سمح لك الأستاذ بالمشاركة " + parts.join(" ");
  }
  function setDraw(on, color) {
    if (!S.board) return;
    if (on === !!S.draw && !on) return;
    S.draw = on; S.board.setCanDraw(on, S.peer && S.peer.id, S.name, color);
    if (on) { S.hand = false; toast("سمح لك الأستاذ بالرسم على السبورة ✏️"); }
    updateNote(); renderBar();
  }
  function showAns(mode) {
    const f = $("#ansBar"); if (!f) return;
    if (!mode) { f.hidden = true; if (S.board) S.board.setHighlight(null); return; }
    f.hidden = false; const inp = $("#ansInput"), btn = $("#ansSend");
    $("#ansMsg").textContent = mode === "done" ? "✓ تم إرسال إجابتك" : "✍️ اكتب إجابتك في الخانة";
    inp.disabled = btn.disabled = mode === "done";
    if (mode === "ask") { inp.value = ""; setTimeout(() => inp.focus(), 120); }
    else setTimeout(() => { if (!S.askBox) showAns(null); }, 2500);
  }
  function stopLocal() {
    removeTile("__me");
    S.outCalls.forEach((c) => { try { c.close(); } catch (e) {} }); S.outCalls.clear();
    if (S.local) { S.local.getTracks().forEach((t) => t.stop()); S.local = null; }
  }
  async function applyPerm(mic, cam) {
    stopLocal();
    S.hand = false; renderBar();
    if (!mic && !cam) { S.perm = null; updateNote(); renderBar(); toast("تم إلغاء إذن المشاركة"); return; }
    try {
      S.local = await navigator.mediaDevices.getUserMedia({
        audio: mic ? AUDIO : false,
        video: cam ? { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 12 }, facingMode: "user" } : false });
    } catch (e) { toast("تعذر تشغيل المايك أو الكاميرا. تحقق من أذونات المتصفح."); return; }
    if (S.local.getVideoTracks().length) addTile("__me", S.local);   // يرى التلميذ كاميرته أيضاً
    S.perm = { mic, cam }; updateNote(); renderBar();
    callPeers(true);
  }
  function callPeers(fresh) {
    if (!S.local || !S.peer) return;
    [tid(), ...S.roster.map((r) => r.id)].forEach((id) => {
      if (S.outCalls.has(id) && !fresh) return;
      const call = S.peer.call(id, S.local, { metadata: { kind: "student" } });
      S.outCalls.set(id, call);
      call.on("close", () => { if (S.outCalls.get(id) === call) S.outCalls.delete(id); });
    });
  }

  /* ---------- التفاعل (تصفيق/إعجاب) ---------- */
  const REACTS = ["👏", "👍", "❤️", "🔥"];
  function showReact(e) {
    if (!REACTS.includes(e)) return;
    const box = $("#floats"); if (!box) return;
    const n = e === "👏" ? 6 : 4;
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        const f = h("span", { class: "fl", text: e });
        f.style.left = 8 + Math.random() * 80 + "%";
        box.append(f); setTimeout(() => f.remove(), 2400);
      }, i * 140);
    }
  }

  /* ---------- ربط الأزرار ---------- */
  $("#btnTeacher").onclick = startTeacher;
    $("#bgFile").onchange = (e) => { pickImages(e.target.files); e.target.value = ""; };
  async function invite() {
    const url = location.origin + location.pathname + "?room=" + S.code;
    const text = "انضم إلى حصتي على إرتقِ. الرمز: " + S.code + "\n" + url;
    try { if (navigator.share) { await navigator.share({ title: "إرتقِ", text }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(text); toast("تم نسخ رابط الدعوة"); } catch (e) { prompt("انسخ الدعوة:", text); }
  }
  $("#codeChip").onclick = async () => { try { await navigator.clipboard.writeText(S.code); toast("تم نسخ الرمز"); } catch (e) { toast("الرمز: " + S.code); } };
  $("#btnEnd").onclick = () => {
    if (!confirm("إنهاء الحصة لجميع التلاميذ؟ تأكد من حفظ السبورة أولاً.")) return;
    broadcast({ t: "end" }); DB.del(S.saveKey); S.saveKey = null; setTimeout(() => cleanup(), 400);
  };
  $("#btnLeave").onclick = () => { if (confirm("مغادرة الحصة؟")) { S.ended = true; cleanup(); } };
  $("#bxSave").onclick = () => bxSave(false); $("#bxClear").onclick = () => bxSave(true); $("#bxClose").onclick = () => ($("#bxModal").hidden = true);
  $("#bxInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); bxSave(false); } });
  $("#qzClose").onclick = () => ($("#qzModal").hidden = true);
  $("#qzSave").onclick = qzSave;
  $("#qzStartBtn").onclick = () => { qzSave(); if (S.qz.items.length && !S.qz.live) { $("#qzModal").hidden = true; qzStart(); } };
  $("#qzAll").onclick = qzAllow;
  $("#qzNext").onclick = () => { const z = S.qz; if (!z.live) return; if (!z.revealed) qzReveal(); else { clearTimeout(z.advT); qzNext(); } };
  $("#qzResAll").onclick = () => qzResShow(null);
  $("#qzResClose").onclick = qzResClose;
  $("#qzStop").onclick = () => { if (confirm("إنهاء الأسئلة؟")) qzStop(); };
  $("#upClose").onclick = () => ($("#upModal").hidden = true);
  $("#upGo").onclick = () => { window.open(location.origin + location.pathname, "_blank"); $("#upModal").hidden = true; };
  $("#btnCalc").onclick = () => calc.toggle();
  initPipDrag();
  $("#tapPlay").onclick = unmuteAll;
  document.querySelectorAll(".tab").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
  $("#ansBar").onsubmit = (e) => {
    e.preventDefault(); const t = $("#ansInput").value.trim(); if (!t || !S.askBox) return;
    sendT({ t: "ans", box: S.askBox, text: t });
    $("#ansInput").disabled = $("#ansSend").disabled = true; $("#ansMsg").textContent = "جارٍ الإرسال…";
  };
  $("#chatForm").onsubmit = (e) => {
    e.preventDefault();
    const inp = $("#chatInput"), text = inp.value.trim(); if (!text) return; inp.value = "";
    if (S.role === "teacher") { const m = { t: "chat", name: S.name, text }; broadcast(m); addChat(m); }
    else { try { S.conn.send({ t: "chat", text }); } catch (er) {} }
  };
  window.addEventListener("beforeunload", (e) => { if (S.role === "teacher" && !S.ended && S.students.size) { e.preventDefault(); e.returnValue = ""; } });

  /* واجهة للحسابات (accounts.js) */
  window.IRTAQY_APP = {
    teacher(code, name, quality, verify, plan) { S.fixed = { code, verify, plan }; $("#tName").value = name; $("#tQuality").value = quality; startTeacher(); },
    student(code, name, getTicket) { window.IRTAQY_APP.__acct = true; S.fixedStudent = true; S.getTicket = getTicket; $("#sName").value = name; $("#sCode").value = code; startStudent(); }
  };
  $("#btnStudent").onclick = () => { window.IRTAQY_APP.__acct = false; S.fixedStudent = false; S.getTicket = null; startStudent(); };

  /* ---------- البداية ---------- */
  const v = "v" + C.VERSION;
  $("#verTop").textContent = "الإصدار " + C.VERSION; $("#verFoot").textContent = v; $("#verRoom").textContent = v;
  const lastS = lsGet("irtaqy_s"), lastN = lsGet("irtaqy_n");
  if (lastN) { $("#tName").value = lastN; $("#sName").value = lastN; }
  if (lastS && lastS.code && Date.now() - lastS.t < 6 * 3600e3 && !new URLSearchParams(location.search).get("room")) { $("#sCode").value = lastS.code; $("#sName").value = lastS.name || lastN || ""; }
  const room = new URLSearchParams(location.search).get("room");
  if (room) { $("#sCode").value = room.toUpperCase().slice(0, 6); $("#cardStudent").scrollIntoView({ block: "center" }); $("#sName").focus(); }
  $("#sCode").addEventListener("input", (e) => (e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")));
})();
