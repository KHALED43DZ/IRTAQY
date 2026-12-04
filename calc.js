/* إرتقِ | IRTAQY — الآلة الحاسبة العائمة (تُسحب من رأسها) */
class IrtaqyCalc {
  constructor(o) {
    this.host = o.host; this.onShow = o.onShow || function () {}; this.onClose = o.onClose || function () {};
    this.expr = ""; this.res = ""; this.done = false; this.el = null;
  }
  get isOpen() { return !!this.el && !this.el.hidden; }
  toggle() { this.isOpen ? this.close() : this.open(); }
  open() { if (!this.el) this.build(); this.el.hidden = false; this.render(); this.onShow(this.expr || "0", this.res); }
  close() { if (this.el) this.el.hidden = true; this.onClose(); }
  build() {
    const d = document.createElement("div"); d.className = "calc"; d.hidden = true; d.dir = "ltr";
    d.innerHTML = '<div class="calc-h"><span>🧮 الآلة الحاسبة</span><button type="button" class="calc-x" aria-label="إغلاق">✕</button></div><div class="calc-d"><div class="calc-e"></div><div class="calc-r"></div></div><div class="calc-k"></div>';
    const kb = d.querySelector(".calc-k");
    ["C", "⌫", "(", ")", "7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "=", "+"].forEach((k) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = k;
      b.className = /[0-9.]/.test(k) ? "n" : k === "=" ? "eq" : "o"; b.addEventListener("click", () => this.press(k)); kb.append(b);
    });
    d.querySelector(".calc-x").addEventListener("click", () => this.close());
    const hd = d.querySelector(".calc-h"); let drag = null;
    hd.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".calc-x")) return;
      const r = d.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, hr: this.host.getBoundingClientRect() };
      hd.setPointerCapture(e.pointerId);
    });
    hd.addEventListener("pointermove", (e) => {
      if (!drag) return; const r = d.getBoundingClientRect();
      const x = Math.min(drag.hr.width - r.width, Math.max(0, e.clientX - drag.hr.left - drag.dx));
      const y = Math.min(drag.hr.height - r.height, Math.max(0, e.clientY - drag.hr.top - drag.dy));
      d.style.left = x + "px"; d.style.top = y + "px"; d.style.transform = "none";
    });
    hd.addEventListener("pointerup", () => (drag = null)); hd.addEventListener("pointercancel", () => (drag = null));
    this.host.append(d); this.el = d; this.ex = d.querySelector(".calc-e"); this.rs = d.querySelector(".calc-r");
  }
  press(k) {
    const OPS = "+−×÷";
    if (k === "C") { this.expr = ""; this.res = ""; this.done = false; }
    else if (k === "⌫") { if (this.done) { this.expr = ""; this.res = ""; this.done = false; } else this.expr = this.expr.slice(0, -1); }
    else if (k === "=") { if (!this.expr) return; this.res = this.calc(this.expr); this.done = true; }
    else {
      if (this.done) { this.expr = /[0-9.(]/.test(k) ? "" : (this.res && this.res !== "خطأ" ? this.res : ""); this.res = ""; this.done = false; }
      if (OPS.includes(k) && OPS.includes(this.expr.slice(-1)) && !(k === "−" && "×÷".includes(this.expr.slice(-1)))) this.expr = this.expr.slice(0, -1);
      if (this.expr.length < 60) this.expr += k;
    }
    this.render(); this.onShow(this.expr || "0", this.res);
  }
  render() { this.ex.textContent = this.expr || "0"; this.rs.textContent = this.res ? "= " + this.res : ""; }
  calc(src) {
    const t = src.match(/\d*\.?\d+|\d+\.|[+−×÷()]/g) || []; let i = 0;
    if (t.join("") !== src) return "خطأ";
    let open = 0; t.forEach((x) => { if (x === "(") open++; if (x === ")") open--; }); for (; open > 0; open--) t.push(")");
    const peek = () => t[i], next = () => t[i++];
    const expr = () => { let v = term(); while (peek() === "+" || peek() === "−") { const o = next(), r = term(); v = o === "+" ? v + r : v - r; } return v; };
    const term = () => { let v = fac(); while (peek() === "×" || peek() === "÷") { const o = next(), r = fac(); v = o === "×" ? v * r : v / r; } return v; };
    const fac = () => {
      const x = next();
      if (x === "−") return -fac(); if (x === "+") return fac();
      if (x === "(") { const v = expr(); if (next() !== ")") throw 0; return v; }
      if (x === undefined || !/^[\d.]/.test(x)) throw 0;
      const n = parseFloat(x); if (isNaN(n)) throw 0; return n;
    };
    try { const v = expr(); if (i < t.length || !isFinite(v)) return "خطأ"; return String(parseFloat(v.toPrecision(12))); } catch (e) { return "خطأ"; }
  }
}
window.IrtaqyCalc = IrtaqyCalc;
