/* إرتقِ | IRTAQY — السبورة التفاعلية v1.1: صفحات متعددة + خلفية صورة + ممحاة حقيقية */
class IrtaqyBoard {
  constructor(canvas, opts = {}) {
    this.cv = canvas; this.ctx = canvas.getContext("2d");
    this.W = 1600; this.H = 900;
    canvas.width = this.W; canvas.height = this.H;
    this.layer = document.createElement("canvas");   // طبقة الرسم (للممحاة الحقيقية)
    this.layer.width = this.W; this.layer.height = this.H;
    this.lctx = this.layer.getContext("2d");
    this.editable = !!opts.editable;
    this.emit = opts.onEvent || function () {};
    this.onChange = opts.onChange || function () {};
    this.onView = opts.onView || function () {};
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
  newPage() { return { strokes: [], bg: null, img: null }; }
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
  render(ctx) {
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, this.W, this.H);
    const im = this.page.img;
    if (im) {
      const k = Math.min(this.W / im.width, this.H / im.height);
      const w = im.width * k, h = im.height * k;
      ctx.drawImage(im, (this.W - w) / 2, (this.H - h) / 2, w, h);
    }
    ctx.drawImage(this.layer, 0, 0);
  }
  compose() { this.render(this.ctx); }
  redraw() {
    this.lctx.clearRect(0, 0, this.W, this.H);
    this.page.strokes.forEach((s) => this.drawStroke(s));
    this.compose();
  }
  loadImg(p) {
    if (!p.bg || p.img) return;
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
    this.pi = i; this.cur = null; this.redoStack = []; this.resetView(); this.loadImg(this.page); this.redraw(); this.onChange(); this.emit({ t: "page", i });
  }
  addPage() {
    this.pages.push(this.newPage()); this.pi = this.pages.length - 1; this.cur = null; this.redoStack = [];
    this.resetView(); this.redraw(); this.onChange(); this.emit({ t: "addpage" });
  }
  setBg(data) {
    const p = this.page; p.bg = data || null; p.img = null; this.loadImg(p); this.compose(); this.onChange();
    this.emit({ t: "bg", i: this.pi, data: p.bg });
  }

  /* ---------- الحالة الكاملة (للتلميذ الجديد) ---------- */
  serialize() { return { pi: this.pi, view: { k: this.vk, ox: this.vox, oy: this.voy }, pages: this.pages.map((p) => ({ strokes: p.strokes, bg: p.bg })) }; }
  load(st) {
    const pages = st && Array.isArray(st.pages) && st.pages.length ? st.pages : [{ strokes: [], bg: null }];
    this.pages = pages.map((p) => ({ strokes: p.strokes || [], bg: p.bg || null, img: null }));
    this.pi = Math.min(Math.max(0, (st && st.pi) | 0), this.pages.length - 1);
    this.cur = null; this.redoStack = []; this.loadImg(this.page); this.redraw(); this.onChange();
    if (st && st.view) this.applyRemoteView(st.view.k, st.view.ox, st.view.oy); else this.applyView();
  }
  toBlob(cb) {
    const c = document.createElement("canvas"); c.width = this.W; c.height = this.H;
    this.render(c.getContext("2d")); c.toBlob(cb, "image/png");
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
        case "stick": if (m.off) this.hideStick(); else this.showStick(Number(m.x), Number(m.y)); break;
        case "view": this.applyRemoteView(m.k, m.ox, m.oy); break;
        case "page": if (m.i >= 0 && m.i < this.pages.length) { this.pi = m.i; this.cur = null; this.resetView(); this.loadImg(this.page); this.redraw(); this.onChange(); } break;
        case "addpage": this.pages.push(this.newPage()); this.pi = this.pages.length - 1; this.cur = null; this.resetView(); this.redraw(); this.onChange(); break;
        case "bg": { const p = this.pages[m.i]; if (!p) break; p.bg = m.data || null; p.img = null; if (m.i === this.pi) { this.loadImg(p); this.compose(); } this.onChange(); break; }
      }
    } catch (e) { /* تجاهل الرسائل التالفة */ }
  }

  bind() {
    if (!this.editable) return;               // التلميذ لا يرسم ولا يكبّر: يتبع عرض الأستاذ
    const cv = this.cv, st = this.stage;
    let drawing = false, panning = false, stickOn = false, pid = null, g = null;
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
      if (this.ptrs.size === 2) { cancelStroke(); panning = false; if (stickOn) { stickOn = false; this.hideStick(); } const t = two(); g = { d: t.d, px: (t.cx - this.x) / this.k, py: (t.cy - this.y) / this.k, k: this.k }; return; }
      if (this.ptrs.size > 2) return;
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
