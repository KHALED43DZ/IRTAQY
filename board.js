/* إرتقِ | IRTAQY — السبورة التفاعلية v1.1: صفحات متعددة + خلفية صورة + ممحاة حقيقية */
class IrtaqyBoard {
  constructor(canvas, opts = {}) {
    this.cv = canvas; this.ctx = canvas.getContext("2d");
    this.W = 1600; this.H = 900;
    canvas.width = this.W; canvas.height = this.H;
    this.layer = document.createElement("canvas");   // طبقة الرسم (للممحاة الحقيقية)
    this.layer.width = this.W; this.layer.height = this.H;
    this.lctx = this.layer.getContext("2d");
    this.layer2 = document.createElement("canvas");  // طبقة رسوم التلاميذ (منفصلة عن رسم الأستاذ)
    this.layer2.width = this.W; this.layer2.height = this.H;
    this.sctx = this.layer2.getContext("2d");
    this.scur = new Map(); this.canDraw = false; this.myId = ""; this.myName = ""; this.myColor = "#2563EB";
    this.spend = []; this.stimer = null;
    this.editable = !!opts.editable;
    this.emit = opts.onEvent || function () {};
    this.onChange = opts.onChange || function () {};
    this.onView = opts.onView || function () {};
    this.onBoxes = opts.onBoxes || function () {};
    this.onBoxEdit = opts.onBoxEdit || function () {};
    this.selBox = null; this.hl = null; this.bt = null;
    this.k = 1; this.x = 0; this.y = 0; this.panMode = false; this.ptrs = new Map();
    this.mode = "draw"; this.st = null; this.sx = 0; this.sy = 0;
    this.vk = 1; this.vox = 0; this.voy = 0; this.ignoreView = false; this.redoStack = []; this.vt = null;
    this.stage = canvas.parentElement; canvas.style.transformOrigin = "0 0";
    this.stickEl = this.mkStick();
    this.pages = [this.newPage()]; this.pi = 0; this.cur = null;
    this.color = "#111827"; this.width = 14; this.penOnly = false;
    this.pending = []; this.timer = null; this.raf = 0;
    this.redraw();
    this.bind();
  }
  newPage() { return { strokes: [], bg: null, img: null, ss: [], boxes: [] }; }
  get page() { return this.pages[this.pi]; }
  setTool(color, width) { this.color = color; this.width = width; }
  setPenOnly(v) { this.penOnly = v; this.cv.style.touchAction = v ? "pan-y pinch-zoom" : "none"; }

  /* ---------- التكبير والتحريك (يتحكم به الأستاذ ويتبعه التلاميذ) ---------- */
  setMode(m) { if (this.mode === "stick" && m !== "stick") this.hideStick(); this.mode = m; }
  /* ---------- العصا (مؤشر الأستاذ) ---------- */
  mkStick() {
    if (!this.stage) return null;
    const d = document.createElement("div"); d.className = "stick";
    d.innerHTML = '<svg viewBox="0 0 20 200" preserveAspectRatio="none" width="100%" height="100%"><defs><linearGradient id="stkg" x1="0" x2="1"><stop offset="0" stop-color="#8B5A2B"/><stop offset=".45" stop-color="#E0B070"/><stop offset="1" stop-color="#6B4220"/></linearGradient></defs><path d="M7 3Q7 0 10 0Q13 0 13 3L19 195Q19 200 10 200Q1 200 1 195Z" fill="url(#stkg)" stroke="#3b2411" stroke-width="1"/><path d="M7 3Q7 0 10 0Q13 0 13 3L13.3 16H6.7Z" fill="#C8102E"/></svg>';
    this.stage.append(d); return d;
  }
  showStick(nx, ny) {
    const el = this.stickEl; if (!el || !isFinite(nx) || !isFinite(ny)) return;
    const cr = this.cv.getBoundingClientRect(), sr = this.stage.getBoundingClientRect();
    const H = Math.max(90, sr.height * 0.55), W = Math.max(13, H * 0.075);
    const px = cr.left - sr.left + nx * cr.width;
    const py = Math.min(cr.top - sr.top + ny * cr.height, sr.height + H * 0.65);   // يبقى الجزء العلوي ظاهراً حتى لو نزل الإصبع تحت الإطار
    el.style.display = "block"; el.style.width = W + "px"; el.style.height = H + "px";
    el.style.transform = "translate(" + (px - W / 2) + "px," + (py - H) + "px) rotate(-16deg)";
  }
  moveStick(e) {
    const r = this.cv.getBoundingClientRect(), c = (v) => Math.min(2, Math.max(-0.5, v));
    this.sx = c((e.clientX - r.left) / r.width); this.sy = c((e.clientY - r.top) / r.height);
    this.showStick(this.sx, this.sy);
    if (!this.st) this.st = setTimeout(() => { this.st = null; this.emit({ t: "stick", x: +this.sx.toFixed(4), y: +this.sy.toFixed(4) }); }, 40);
  }
  hideStick() {
    if (this.stickEl) this.stickEl.style.display = "none";
    clearTimeout(this.st); this.st = null;
    if (this.editable) this.emit({ t: "stick", off: 1 });
  }
  sz() { const r = this.stage.getBoundingClientRect(); return [r.width || 1, r.height || 1]; }
  applyView() {
    const [w, h] = this.sz(), k = this.ignoreView ? 1 : this.vk;
    this.k = k; this.x = -this.vox * w * k; this.y = -this.voy * h * k;
    this.cv.style.transform = k <= 1.001 ? "none" : "translate(" + this.x + "px," + this.y + "px) scale(" + k + ")";
    this.onView();
  }
  setView(k, x, y) {
    const [w, h] = this.sz(); k = Math.min(5, Math.max(1, k));
    x = Math.min(0, Math.max(w - w * k, x)); y = Math.min(0, Math.max(h - h * k, y));
    this.vk = k; this.vox = Math.abs(x / (w * k)) || 0; this.voy = Math.abs(y / (h * k)) || 0;
    this.applyView(); this.emitView();
  }
  emitView() {
    if (!this.editable || this.vt) return;
    this.vt = setTimeout(() => { this.vt = null; this.emit({ t: "view", k: +this.vk.toFixed(3), ox: +this.vox.toFixed(4), oy: +this.voy.toFixed(4) }); }, 60);
  }
  applyRemoteView(k, ox, oy) {
    const c = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));
    this.vk = c(k, 1, 5); const m = 1 - 1 / this.vk;
    this.vox = c(ox, 0, m); this.voy = c(oy, 0, m); this.applyView();
  }
  setIgnoreView(v) { this.ignoreView = v; this.applyView(); }
  zoomAt(nk, cx, cy) {
    nk = Math.min(5, Math.max(1, nk));
    const px = (cx - this.x) / this.k, py = (cy - this.y) / this.k;
    this.setView(nk, cx - px * nk, cy - py * nk);
  }
  zoomBy(f) { const [w, h] = this.sz(); this.zoomAt(this.vk * f, w / 2, h / 2); }
  resetView() { this.setView(1, 0, 0); }

  /* ---------- العرض ---------- */
  schedule() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.compose(); }); }
  render(ctx, plain) {
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, this.W, this.H);
    const im = this.page.img;
    if (im) {
      const k = Math.min(this.W / im.width, this.H / im.height);
      const w = im.width * k, h = im.height * k;
      ctx.drawImage(im, (this.W - w) / 2, (this.H - h) / 2, w, h);
    }
    ctx.drawImage(this.layer, 0, 0);
    ctx.drawImage(this.layer2, 0, 0);
    this.drawBoxes(ctx, !plain && this.editable && this.mode === "box");
  }
  compose() { this.render(this.ctx); }
  redraw() {
    this.lctx.clearRect(0, 0, this.W, this.H); this.sctx.clearRect(0, 0, this.W, this.H);
    this.page.strokes.forEach((s) => this.drawStroke(s));
    (this.page.ss || []).forEach((s) => this.sDraw(s));
    this.compose();
  }
  loadImg(p) {
    if (!p.bg || p.img) return;
    if (typeof p.bg !== "string" || p.bg.length > 4e6 || !/^data:image\/(jpeg|png|webp|gif);base64,/.test(p.bg)) { p.bg = null; return; }   // لا نقبل إلا صوراً مضمّنة
    const im = new Image();
    im.onload = () => { p.img = im; if (this.page === p) this.compose(); };
    im.src = p.bg;
  }
  style(s) {
    const c = this.lctx, er = s.c === "erase";
    c.globalCompositeOperation = er ? "destination-out" : "source-over";
    c.strokeStyle = er ? "#000" : s.c; c.fillStyle = c.strokeStyle;
    c.lineWidth = s.w; c.lineCap = "round"; c.lineJoin = "round";
  }
  drawStroke(s) {
    if (!s || !s.p || !s.p.length) return;
    const c = this.lctx; this.style(s);
    const P = s.p.map(([x, y]) => [x * this.W, y * this.H]), n = P.length;
    c.beginPath(); c.arc(P[0][0], P[0][1], s.w / 2, 0, Math.PI * 2); c.fill();
    if (n > 1) {
      c.beginPath(); c.moveTo(P[0][0], P[0][1]);
      for (let i = 1; i < n - 1; i++) c.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
      c.lineTo(P[n - 1][0], P[n - 1][1]); c.stroke();
    }
  }

  /* ---------- خانات الكتابة والإجابات ---------- */
  findBox(id) { for (const p of this.pages) { const b = p.boxes.find((x) => x.id === id); if (b) return b; } return null; }
  setHighlight(id) { this.hl = id || null; this.schedule(); }
  rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
  drawBoxes(c, handles) {
    const W = this.W, H = this.H;
    for (const b of this.page.boxes) {
      const x = b.x * W, y = b.y * H, w = b.w * W, h = b.h * H, a = b.ans, sel = handles && this.selBox === b.id;
      c.save(); c.setLineDash(a ? [] : [18, 10]); c.lineWidth = sel ? 7 : 5;
      c.strokeStyle = this.hl === b.id ? "#F2B632" : a ? a.c : "#2563EB";
      c.fillStyle = a ? "rgba(255,255,255,.94)" : "rgba(37,99,235,.08)";
      this.rr(c, x, y, w, h, 14); c.fill(); c.stroke(); c.setLineDash([]);
      if (a) {
        let fs = h * 0.56; c.font = "700 " + fs + "px Cairo, Tahoma, sans-serif";
        const tw = c.measureText(a.t).width;
        if (tw > w * 0.9) { fs = fs * w * 0.9 / tw; c.font = "700 " + fs + "px Cairo, Tahoma, sans-serif"; }
        c.fillStyle = "#111827"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(a.t, x + w / 2, y + h / 2 + fs * 0.04);
        if (a.n) {
          c.font = "700 34px Cairo, Tahoma, sans-serif";
          const nm = "✍️ " + a.n, nw = c.measureText(nm).width + 22, ty = y > 60 ? y - 50 : y + h + 8;
          c.fillStyle = a.c; this.rr(c, x, ty, nw, 42, 21); c.fill();
          c.fillStyle = "#fff"; c.textAlign = "left"; c.fillText(nm, x + 11, ty + 22);
        }
      }
      if (sel) { c.fillStyle = "#2563EB"; c.fillRect(x + w - 26, y + h - 26, 36, 36); }
      c.restore();
    }
  }
  cleanAns(a) {
    if (!a) return null;
    return { n: String(a.n || "").slice(0, 30), c: /^#[0-9a-fA-F]{6}$/.test(a.c) ? a.c : "#2563EB", t: String(a.t || "").slice(0, 40) };
  }
  setAnswer(id, ans) {
    const b = this.findBox(id); if (!b) return;
    b.ans = this.cleanAns(ans); this.schedule(); this.onBoxes();
    if (this.editable) this.emit({ t: "bxans", id, ans: b.ans });
  }
  removeBox(id) {
    const p = this.page, n = p.boxes.length; p.boxes = p.boxes.filter((b) => b.id !== id);
    if (p.boxes.length === n) return;
    if (this.selBox === id) this.selBox = null;
    this.schedule(); this.onBoxes(); if (this.editable) this.emit({ t: "bxdel", i: this.pi, id });
  }
  emitBox(b, now) {
    const send = () => { this.bt = null; this.emit({ t: "bx", i: this.pi, b: { id: b.id, x: +b.x.toFixed(4), y: +b.y.toFixed(4), w: +b.w.toFixed(4), h: +b.h.toFixed(4) } }); };
    if (now) { clearTimeout(this.bt); send(); } else if (!this.bt) this.bt = setTimeout(send, 50);
  }

  /* ---------- رسوم التلاميذ (بإذن الأستاذ) ---------- */
  sLabel(s) {
    if (!s.n) return;
    const c = this.sctx; c.globalCompositeOperation = "source-over"; c.font = "700 44px Cairo, Tahoma, sans-serif";
    const tw = c.measureText(s.n).width + 24;
    const x0 = Math.min(Math.max(4, s.p[0][0] * this.W + 14), this.W - tw - 4), y0 = Math.max(4, s.p[0][1] * this.H - 62);
    c.fillStyle = s.c; c.beginPath();
    if (c.roundRect) c.roundRect(x0, y0, tw, 52, 12); else c.rect(x0, y0, tw, 52);
    c.fill(); c.fillStyle = "#fff"; c.textBaseline = "middle"; c.fillText(s.n, x0 + 12, y0 + 27);
  }
  sDraw(s) {
    if (!s || !s.p || !s.p.length) return;
    const c = this.sctx; c.globalCompositeOperation = "source-over";
    c.strokeStyle = s.c; c.fillStyle = s.c; c.lineWidth = s.w; c.lineCap = "round"; c.lineJoin = "round";
    const P = s.p.map(([x, y]) => [x * this.W, y * this.H]), n = P.length;
    c.beginPath(); c.arc(P[0][0], P[0][1], s.w / 2, 0, Math.PI * 2); c.fill();
    if (n > 1) { c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < n; i++) c.lineTo(P[i][0], P[i][1]); c.stroke(); }
  }
  sBegin(id, name, color, width, x, y) {
    if (!isFinite(x) || !isFinite(y) || this.page.ss.length > 400) return;
    const col = /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#2563EB";
    const s = { id, n: String(name || "").slice(0, 30), c: col, w: Math.min(24, Math.max(3, width || 10)), p: [[x, y]] };
    this.scur.set(id, s); this.page.ss.push(s); this.sDraw(s); this.schedule();
  }
  sExtend(id, pts) {
    const s = this.scur.get(id); if (!s || !Array.isArray(pts)) return;
    const c = this.sctx; c.strokeStyle = s.c; c.lineWidth = s.w; c.lineCap = "round"; c.lineJoin = "round";
    for (const q of pts) {
      const x = Number(q && q[0]), y = Number(q && q[1]); if (!isFinite(x) || !isFinite(y) || s.p.length > 3000) continue;
      const a = s.p[s.p.length - 1]; s.p.push([x, y]);
      c.beginPath(); c.moveTo(a[0] * this.W, a[1] * this.H); c.lineTo(x * this.W, y * this.H); c.stroke();
    }
    this.schedule();
  }
  sEnd(id) { this.scur.delete(id); }
  sClear() { this.page.ss = []; this.scur.clear(); this.redraw(); if (this.editable) this.emit({ t: "sclear" }); }
  setCanDraw(on, id, name, color) {
    this.canDraw = !!on; if (id) this.myId = id; if (name) this.myName = name; if (color) this.myColor = color;
    if (!this.editable) this.cv.style.touchAction = on ? "none" : "auto";
  }
  bindStudent() {
    const cv = this.cv; let drawing = false, flushT = null, pend = [];
    const pt = (e) => { const r = cv.getBoundingClientRect(), cl = (v) => Math.min(1, Math.max(0, v)); return [+cl((e.clientX - r.left) / r.width).toFixed(4), +cl((e.clientY - r.top) / r.height).toFixed(4)]; };
    const flush = () => { clearTimeout(flushT); flushT = null; if (pend.length) { this.emit({ t: "sm", p: pend }); pend = []; } };
    cv.addEventListener("pointerdown", (e) => {
      if (!this.canDraw || e.button > 0) return;
      e.preventDefault(); cv.setPointerCapture(e.pointerId); drawing = true;
      const [x, y] = pt(e);
      this.sBegin(this.myId, this.myName, this.myColor, 10, x, y); this.emit({ t: "sb", x, y });
    });
    cv.addEventListener("pointermove", (e) => {
      if (!drawing) return; e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e], pts = (evs.length ? evs : [e]).map(pt);
      this.sExtend(this.myId, pts); pend.push(...pts);
      if (!flushT) flushT = setTimeout(flush, 40);
    });
    const up = () => { if (!drawing) return; drawing = false; flush(); this.sEnd(this.myId); this.emit({ t: "se" }); };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  }

  /* ---------- الرسم ---------- */
  begin(color, width, x, y) {
    this.redoStack = [];
    this.cur = { c: color, w: width, p: [[x, y]] };
    this.page.strokes.push(this.cur);
    this.drawStroke(this.cur); this.schedule();
  }
  extend(pts) {
    const s = this.cur; if (!s) return;
    const c = this.lctx; this.style(s);
    const W = this.W, H = this.H;
    for (const p of pts) {
      s.p.push(p); const n = s.p.length;
      c.beginPath();
      if (n === 2) { c.moveTo(s.p[0][0] * W, s.p[0][1] * H); c.lineTo((s.p[0][0] + p[0]) / 2 * W, (s.p[0][1] + p[1]) / 2 * H); }
      else {
        const a = s.p[n - 3], b = s.p[n - 2];
        c.moveTo((a[0] + b[0]) / 2 * W, (a[1] + b[1]) / 2 * H);
        c.quadraticCurveTo(b[0] * W, b[1] * H, (b[0] + p[0]) / 2 * W, (b[1] + p[1]) / 2 * H);
      }
      c.stroke();
    }
    this.schedule();
  }
  end() {
    const s = this.cur; this.cur = null;
    if (s && s.p.length > 1) {
      const n = s.p.length, a = s.p[n - 2], b = s.p[n - 1], c = this.lctx; this.style(s);
      c.beginPath(); c.moveTo((a[0] + b[0]) / 2 * this.W, (a[1] + b[1]) / 2 * this.H); c.lineTo(b[0] * this.W, b[1] * this.H); c.stroke();
      this.schedule();
    }
  }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    if (this.pending.length) { this.emit({ t: "m", p: this.pending }); this.pending = []; }
  }

  /* ---------- أوامر الأستاذ (تُرسل للتلاميذ) ---------- */
  clear() { this.page.strokes = []; this.cur = null; this.redraw(); this.emit({ t: "clear" }); }
  undo() { this.cur = null; const s = this.page.strokes.pop(); if (s) this.redoStack.push(s); this.redraw(); this.emit({ t: "undo" }); }
  redo() { const s = this.redoStack.pop(); if (!s) return; this.page.strokes.push(s); this.redraw(); this.emit({ t: "redo", s }); }
  go(i) {
    if (i < 0 || i >= this.pages.length || i === this.pi) return;
    this.pi = i; this.cur = null; this.scur.clear(); this.redoStack = []; this.resetView(); this.loadImg(this.page); this.redraw(); this.onChange(); this.emit({ t: "page", i });
  }
  addPage() {
    this.pages.push(this.newPage()); this.pi = this.pages.length - 1; this.cur = null; this.scur.clear(); this.redoStack = [];
    this.resetView(); this.redraw(); this.onChange(); this.emit({ t: "addpage" });
  }
  setBg(data) {
    const p = this.page; p.bg = data || null; p.img = null; this.loadImg(p); this.compose(); this.onChange();
    this.emit({ t: "bg", i: this.pi, data: p.bg });
  }

  /* ---------- الحالة الكاملة (للتلميذ الجديد) ---------- */
  serialize() { return { pi: this.pi, view: { k: this.vk, ox: this.vox, oy: this.voy }, pages: this.pages.map((p) => ({ strokes: p.strokes, bg: p.bg, ss: p.ss, boxes: p.boxes })) }; }
  load(st) {
    const pages = st && Array.isArray(st.pages) && st.pages.length ? st.pages : [{ strokes: [], bg: null }];
    this.pages = pages.map((p) => ({ strokes: p.strokes || [], bg: p.bg || null, img: null, ss: Array.isArray(p.ss) ? p.ss : [], boxes: Array.isArray(p.boxes) ? p.boxes : [] }));
    this.scur.clear();
    this.pi = Math.min(Math.max(0, (st && st.pi) | 0), this.pages.length - 1);
    this.cur = null; this.redoStack = []; this.loadImg(this.page); this.redraw(); this.onChange();
    if (st && st.view) this.applyRemoteView(st.view.k, st.view.ox, st.view.oy); else this.applyView();
  }
  toBlob(cb) {
    const c = document.createElement("canvas"); c.width = this.W; c.height = this.H;
    this.render(c.getContext("2d"), true); c.toBlob(cb, "image/png");
  }

  /* ---------- استقبال أحداث الأستاذ (عند التلميذ) ---------- */
  apply(m) {
    try {
      switch (m.t) {
        case "b": this.begin(String(m.c), Number(m.w), Number(m.x), Number(m.y)); break;
        case "m": this.extend(m.p); break;
        case "e": this.end(); break;
        case "clear": this.page.strokes = []; this.cur = null; this.redraw(); break;
        case "undo": this.cur = null; this.page.strokes.pop(); this.redraw(); break;
        case "redo": if (m.s) { this.page.strokes.push(m.s); this.redraw(); } break;
        case "bx": {
          const p = this.pages[m.i], q = m.b; if (!p || !q) break;
          const n = (v) => Math.min(1, Math.max(0, Number(v) || 0)); let b = p.boxes.find((x) => x.id === String(q.id));
          if (!b) { if (p.boxes.length >= 20) break; b = { id: String(q.id).slice(0, 12), x: 0, y: 0, w: 0, h: 0, ans: null }; p.boxes.push(b); }
          b.x = n(q.x); b.y = n(q.y); b.w = n(q.w); b.h = n(q.h); this.schedule(); this.onBoxes(); break;
        }
        case "bxdel": { const p = this.pages[m.i]; if (p) { p.boxes = p.boxes.filter((b) => b.id !== String(m.id)); this.schedule(); this.onBoxes(); } break; }
        case "bxans": { const b = this.findBox(String(m.id)); if (b) { b.ans = this.cleanAns(m.ans); this.schedule(); this.onBoxes(); } break; }
        case "sb": if (m.id !== this.myId) this.sBegin(String(m.id), m.n, String(m.c), Number(m.w), Number(m.x), Number(m.y)); break;
        case "sm": if (m.id !== this.myId) this.sExtend(String(m.id), m.p); break;
        case "se": this.sEnd(String(m.id)); break;
        case "sclear": this.page.ss = []; this.scur.clear(); this.redraw(); break;
        case "stick": if (m.off) this.hideStick(); else this.showStick(Number(m.x), Number(m.y)); break;
        case "view": this.applyRemoteView(m.k, m.ox, m.oy); break;
        case "page": if (m.i >= 0 && m.i < this.pages.length) { this.pi = m.i; this.cur = null; this.scur.clear(); this.resetView(); this.loadImg(this.page); this.redraw(); this.onChange(); } break;
        case "addpage": this.pages.push(this.newPage()); this.pi = this.pages.length - 1; this.cur = null; this.scur.clear(); this.resetView(); this.redraw(); this.onChange(); break;
        case "bg": { const p = this.pages[m.i]; if (!p) break; p.bg = m.data || null; p.img = null; if (m.i === this.pi) { this.loadImg(p); this.compose(); } this.onChange(); break; }
      }
    } catch (e) { /* تجاهل الرسائل التالفة */ }
  }

  bind() {
    if (!this.editable) { this.cv.style.touchAction = "auto"; this.bindStudent(); return; }   // التلميذ يتبع عرض الأستاذ ويرسم فقط بإذنه
    const cv = this.cv, st = this.stage;
    let drawing = false, panning = false, stickOn = false, pid = null, g = null, bdrag = null, lastTap = null;
    const boxDown = (e) => {
      const [x, y] = pt(e), list = this.page.boxes, sel = list.find((b) => b.id === this.selBox);
      if (sel && x >= sel.x + sel.w - 0.045 && x <= sel.x + sel.w + 0.03 && y >= sel.y + sel.h - 0.075 && y <= sel.y + sel.h + 0.05) bdrag = { t: "resize", b: sel };
      else {
        const hit = [...list].reverse().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
        if (hit) {
          this.selBox = hit.id;
          if (lastTap && lastTap.id === hit.id && Date.now() - lastTap.t < 380) { lastTap = null; this.schedule(); this.onBoxEdit(hit); return; }   // نقر مزدوج: كتابة الأستاذ
          bdrag = { t: "move", b: hit, dx: x - hit.x, dy: y - hit.y, px: x, py: y, moved: false };
        }
        else if (list.length < 20) {
          const b = { id: Math.random().toString(36).slice(2, 8), x: 0, y: 0, w: 0.16, h: 0.1, ans: null };
          b.x = Math.min(x, 1 - b.w); b.y = Math.min(y, 1 - b.h); list.push(b); this.selBox = b.id; bdrag = { t: "new", b, sx: x, sy: y, drag: false };
          this.emitBox(b, true); this.onBoxes();
        }
      }
      this.schedule();
    };
    const boxMove = (e) => {
      const [x, y] = pt(e), d = bdrag, b = d.b;
      if (d.t === "new") {
        if (!d.drag && Math.abs(x - d.sx) < 0.02 && Math.abs(y - d.sy) < 0.02) return;
        d.drag = true; b.x = Math.min(d.sx, x); b.y = Math.min(d.sy, y); b.w = Math.max(0.08, Math.abs(x - d.sx)); b.h = Math.max(0.07, Math.abs(y - d.sy));
        b.x = Math.min(b.x, 1 - b.w); b.y = Math.min(b.y, 1 - b.h);
      }
      else if (d.t === "move") { if (Math.abs(x - d.px) > 0.01 || Math.abs(y - d.py) > 0.01) d.moved = true; b.x = Math.min(1 - b.w, Math.max(0, x - d.dx)); b.y = Math.min(1 - b.h, Math.max(0, y - d.dy)); }
      else { b.w = Math.min(1 - b.x, Math.max(0.06, x - b.x)); b.h = Math.min(1 - b.y, Math.max(0.07, y - b.y)); }
      this.schedule(); this.emitBox(b);
    };
    const boxUp = () => {
      const d = bdrag; bdrag = null; if (!d) return;
      if (d.t === "move" && !d.moved) lastTap = { id: d.b.id, t: Date.now() };
      this.emitBox(d.b, true); this.onBoxes();
    };
    const pt = (e) => {
      const r = cv.getBoundingClientRect(), cl = (v) => Math.min(1, Math.max(0, v));
      return [+cl((e.clientX - r.left) / r.width).toFixed(4), +cl((e.clientY - r.top) / r.height).toFixed(4)];
    };
    const rel = (e) => { const r = st.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const two = () => { const [a, b] = [...this.ptrs.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 }; };
    const cancelStroke = () => {
      if (!drawing) return; drawing = false; this.flush(); this.end();
      this.page.strokes.pop(); this.redraw(); this.emit({ t: "undo" });
    };
    cv.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      if (this.penOnly && e.pointerType === "touch") return;
      e.preventDefault(); cv.setPointerCapture(e.pointerId);
      this.ptrs.set(e.pointerId, rel(e));
      if (this.ptrs.size === 2) { cancelStroke(); panning = false; if (stickOn) { stickOn = false; this.hideStick(); } if (bdrag) boxUp(); const t = two(); g = { d: t.d, px: (t.cx - this.x) / this.k, py: (t.cy - this.y) / this.k, k: this.k }; return; }
      if (this.ptrs.size > 2) return;
      if (this.mode === "box") { pid = e.pointerId; boxDown(e); return; }
      if (this.mode === "stick") { stickOn = true; pid = e.pointerId; this.moveStick(e); return; }
      if (this.mode === "pan") { panning = true; pid = e.pointerId; return; }
      drawing = true;
      const [x, y] = pt(e);
      this.begin(this.color, this.width, x, y);
      this.emit({ t: "b", c: this.color, w: this.width, x, y });
    });
    cv.addEventListener("pointermove", (e) => {
      if (!this.ptrs.has(e.pointerId)) return;
      e.preventDefault();
      const prev = this.ptrs.get(e.pointerId), cur = rel(e); this.ptrs.set(e.pointerId, cur);
      if (this.ptrs.size === 2 && g) {
        const t = two(), nk = Math.min(5, Math.max(1, g.k * t.d / g.d));
        this.setView(nk, t.cx - g.px * nk, t.cy - g.py * nk); return;
      }
      if (bdrag && e.pointerId === pid) { boxMove(e); return; }
      if (stickOn && e.pointerId === pid) { this.moveStick(e); return; }
      if (panning && e.pointerId === pid) { this.setView(this.k, this.x + cur[0] - prev[0], this.y + cur[1] - prev[1]); return; }
      if (drawing) {
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        const pts = (evs.length ? evs : [e]).map(pt);
        this.extend(pts); this.pending.push(...pts);
        if (!this.timer) this.timer = setTimeout(() => this.flush(), 40);
      }
    });
    const up = (e) => {
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2) g = null;
      if (panning && e.pointerId === pid) panning = false;
      if (stickOn && e.pointerId === pid) { stickOn = false; this.hideStick(); }
      if (bdrag && e.pointerId === pid) boxUp();
      if (drawing) { drawing = false; this.flush(); this.end(); this.emit({ t: "e" }); }
    };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    st.addEventListener("wheel", (e) => {
      e.preventDefault(); const r = st.getBoundingClientRect();
      this.zoomAt(this.vk * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
  }
}
window.IrtaqyBoard = IrtaqyBoard;
