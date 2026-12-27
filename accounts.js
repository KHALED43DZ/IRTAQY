/* إرتقِ | IRTAQY v2.0 — الحسابات والاشتراكات (Supabase) */
(() => {
  "use strict";
  const C = window.IRTAQY_CONFIG, $ = (s) => document.querySelector(s);
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    kids.flat().forEach((c) => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); });
    return e;
  };
  const go = (id) => document.querySelectorAll(".screen").forEach((e) => (e.hidden = e.id !== id));
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3800); };
  document.querySelectorAll(".verc").forEach((e) => (e.textContent = "الإصدار " + C.VERSION));
  if (C.SUPABASE_URL && C.SUPABASE_KEY && !window.supabase) {   // المكتبة لم تُحمَّل (إنترنت بطيء)
    $("#btnAccount").hidden = true; const n = $("#acctNote"); n.hidden = false;
    n.textContent = "تعذر تحميل مكتبة الحسابات (الإنترنت بطيء). اضغط هنا لإعادة التحميل."; n.style.cursor = "pointer"; n.onclick = () => location.reload(); return;
  }
  if (!(C.SUPABASE_URL && C.SUPABASE_KEY && window.supabase)) { $("#btnAccount").hidden = true; $("#acctNote").hidden = false; return; }

  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);
  const MSG = { "Invalid login credentials": "البريد أو كلمة السر غير صحيحة", "pending exists": "لديك طلب قيد الانتظار", "no access": "لا يوجد اشتراك فعال", "User already registered": "هذا البريد مسجل مسبقاً" };
  const withTimeout = (p, ms) => Promise.race([Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
  const P = (arr) => withTimeout(Promise.all(arr), 15000);
  const isNet = (e) => !!e && (e.status === 0 || e.name === "AuthRetryableFetchError" || /fetch|network|timeout|load failed/i.test(String(e.message || "")));
  function dashError(retry, msg) {
    go("dash"); $("#dashBody").replaceChildren(h("section", { class: "card" }, h("h3", {}, "تعذر تحميل لوحتك"),
      h("p", { class: "hint" }, msg || "الاتصال بطيء أو منقطع. تحقق من الإنترنت ثم أعد المحاولة."), h("button", { class: "btn primary", onclick: () => retry() }, "إعادة المحاولة")));
  }
  const pwMsg = "كلمة السر: 8 أحرف على الأقل، وفيها حرف كبير ورقم ورمز (مثل @ أو #)";
  const pwOK = (p) => p.length >= 8 && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);
  const E = (e) => toast(e && (e.code === "weak_password" || /password should|weak password/i.test(e.message || "")) ? "كلمة السر ضعيفة. " + pwMsg : MSG[e && e.message] || (e && e.message) || "حدث خطأ");
  const dzd = (n) => (n || 0).toLocaleString("en-US") + " دج";
  const sum = (a, k) => a.reduce((t, x) => t + (x[k] || 0), 0);
  const today = () => new Date().toISOString().slice(0, 10);
  const field = (label, id, o = {}) => h("label", {}, label, h("input", { id, ...o }));
  /* ---------- بيانات الدفع: اسم صاحب الحساب · CCP · RIP ---------- */
  const parsePay = (str) => { try { const o = JSON.parse(str); if (o && typeof o === "object") return { n: String(o.n || ""), c: String(o.c || ""), r: String(o.r || "") }; } catch (e) {} return str ? { legacy: String(str) } : null; };
  const packPay = (n, c, r) => JSON.stringify({ n: n.trim().slice(0, 40), c: c.replace(/[^0-9 \-]/g, "").trim().slice(0, 20), r: r.replace(/\D/g, "").slice(0, 24) });
  async function copyTxt(t, msg) { try { await navigator.clipboard.writeText(t); toast(msg); } catch (e) { prompt("انسخ الرقم:", t); } }
  function payBox(str, lead) {
    const o = parsePay(str);
    if (!o || (!o.legacy && !o.n && !o.c && !o.r)) return h("p", { class: "hint" }, lead + ": اسأل عن طريقة الدفع.");
    if (o.legacy) return h("p", { class: "pay" }, lead + ": " + o.legacy);
    return h("div", {}, h("p", { class: "hint" }, lead + ":"), h("div", { class: "paybox" },
      h("div", { class: "payline" }, "صاحب الحساب : ", h("b", {}, o.n || "—")),
      o.c ? h("div", { class: "payline" }, "CCP : ", h("bdi", { dir: "ltr", class: "num" }, o.c)) : null,
      o.r ? h("div", { class: "payline" }, "RIP : ", h("bdi", { dir: "ltr", class: "num" }, o.r)) : null,
      o.r ? h("button", { class: "btn light sm", "aria-label": "نسخ رقم RIP", onclick: () => copyTxt(o.r, "تم نسخ رقم RIP") }, "📋 نسخ RIP") : null));
  }
  const payFields = (pre, cur, defName) => { const o = parsePay(cur) || {}; return [
    field("اسم صاحب الحساب", pre + "N", { value: o.n || defName || "", maxlength: 40 }),
    field("رقم الحساب البريدي (CCP)", pre + "C", { value: o.c || "", inputmode: "numeric", maxlength: 20 }),
    field("رقم RIP (لاستعماله في تطبيق بريدي موب)", pre + "R", { value: o.r || "", inputmode: "numeric", maxlength: 24 })]; };
  const payRead = (pre) => packPay($("#" + pre + "N").value, $("#" + pre + "C").value, $("#" + pre + "R").value);
  let me = null, tch = null;
  const inviteT = new URLSearchParams(location.search).get("t");
  let recovering = /type=recovery/.test(location.hash);

  /* ---------- الدخول والتسجيل ---------- */
  function authView(mode) {
    go("auth"); const c = $("#authCard"); c.replaceChildren();
    const reg = mode === "register";
    c.append(...[h("h2", {}, reg ? "إنشاء حساب" : "تسجيل الدخول"),
      inviteT ? h("p", { class: "hint" }, "للاشتراك مع الأستاذ سجّل حساب تلميذ أو ادخل بحسابك.") : null,
      reg && field("الاسم الكامل", "aName", { maxlength: 60 }),
      reg && field("رقم الهاتف", "aPhone", { type: "tel", maxlength: 20 }),
      reg && h("label", {}, "نوع الحساب", h("select", { id: "aRole" }, h("option", { value: "student" }, "تلميذ"), h("option", { value: "teacher" }, "أستاذ"))),
      field("البريد الإلكتروني", "aEmail", { type: "email", autocomplete: "email" }),
      field("كلمة السر", "aPass", { type: "password", autocomplete: reg ? "new-password" : "current-password" }),
      reg && h("p", { class: "note" }, "8 أحرف على الأقل، وفيها حرف كبير ورقم ورمز (مثل @ أو #)."),
      h("button", { class: "btn primary", onclick: (e) => submitAuth(reg, e.currentTarget) }, reg ? "إنشاء الحساب" : "دخول"),
      h("button", { class: "btn light", onclick: () => authView(reg ? "login" : "register") }, reg ? "لدي حساب" : "ليس لدي حساب"),
      !reg && h("button", { class: "btn ghost-d", onclick: resetView }, "نسيت كلمة السر؟")].filter(Boolean));
  }
  function resetView() {
    go("auth"); const c = $("#authCard"); c.replaceChildren(...[h("h2", {}, "استعادة كلمة السر"), h("p", { class: "hint" }, "اكتب بريدك وسنرسل لك رابطاً لتعيين كلمة سر جديدة."),
      field("البريد الإلكتروني", "aEmail", { type: "email", autocomplete: "email" }),
      h("button", { class: "btn primary", onclick: async () => {
        const email = $("#aEmail").value.trim(); if (!email) return toast("اكتب بريدك");
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) return E(error); toast("أُرسل الرابط إلى بريدك. افتحه من نفس الهاتف.");
      } }, "إرسال الرابط"), h("button", { class: "btn light", onclick: () => authView("login") }, "رجوع")]);
  }
  function newPassView() {
    go("auth"); const c = $("#authCard"); c.replaceChildren(...[h("h2", {}, "كلمة سر جديدة"),
      field("كلمة السر الجديدة", "aPass", { type: "password", autocomplete: "new-password" }),
      h("p", { class: "note" }, "8 أحرف على الأقل، وفيها حرف كبير ورقم ورمز (مثل @ أو #)."),
      h("button", { class: "btn primary", onclick: async () => {
        const password = $("#aPass").value; if (!pwOK(password)) return toast(pwMsg);
        const { error } = await sb.auth.updateUser({ password }); if (error) return E(error);
        toast("تم تغيير كلمة السر ✓"); recovering = false; history.replaceState(null, "", location.pathname); boot();
      } }, "حفظ")]);
  }
  async function submitAuth(reg, btn) {
    const email = $("#aEmail").value.trim(), password = $("#aPass").value;
    if (!email || !password) return toast("أدخل بريدك وكلمة السر");
    if (reg && !pwOK(password)) return toast(pwMsg);
    let full_name = "";
    if (reg) { full_name = $("#aName").value.trim(); if (!full_name) return toast("اكتب اسمك"); }
    const phone = reg ? $("#aPhone").value.trim() : "", role = reg ? $("#aRole").value : "";
    const call = () => (reg
      ? sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname, data: { full_name, phone, role } } })
      : sb.auth.signInWithPassword({ email, password }));
    const label = btn ? btn.textContent : ""; if (btn) { btn.disabled = true; btn.textContent = "جارٍ التحقق… قد يستغرق بضع ثوانٍ"; }
    try {
      let r; try { r = await withTimeout(call(), 12000); } catch (e) { r = { error: { message: "timeout" } }; }
      if (isNet(r.error)) { toast("الاتصال بطيء، أعيد المحاولة…"); try { r = await withTimeout(call(), 15000); } catch (e) { r = { error: { message: "timeout" } }; } }
      if (r.error) return isNet(r.error) ? toast("تعذر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.") : E(r.error);
      if (reg && !r.data.session) return toast("تم إنشاء الحساب. افتح بريدك لتأكيده ثم سجّل الدخول.");
    } finally { if (btn) { btn.disabled = false; btn.textContent = label; } }
    boot();
  }

  /* ---------- اللوحة ---------- */
  async function boot() {
    const { data: { session } } = await sb.auth.getSession();   // محلي وسريع
    if (!session) return go("home");
    go("dash"); $("#dashBody").replaceChildren(h("p", { class: "hint" }, "جارٍ تحميل لوحتك…"));
    try {
      const uid = session.user.id;
      const [p, t] = await P([sb.from("profiles").select("id, full_name, role").eq("id", uid).single(), sb.from("teachers").select("*").eq("id", uid).maybeSingle()]);
      if (p.error) { if (isNet(p.error)) throw new Error("net"); return dashError(boot, MSG[p.error.message] || p.error.message); }
      me = p.data; tch = me.role === "teacher" ? t.data : null;
      if (me.role === "teacher" && !tch) return dashError(boot, "لم يُعثر على ملف الأستاذ.");
      await (me.role === "admin" ? renderAdmin() : me.role === "teacher" ? renderTeacher() : renderStudent());
    } catch (e) { dashError(boot); }
  }
  const daysLeft = (d) => Math.ceil((new Date(d) - new Date(today())) / 864e5);
  const card = (title, ...kids) => h("section", { class: "card" }, h("h3", {}, title), ...kids);

  function upgradeForm(cfg) {
    const pm = +cfg.price_monthly, py = +cfg.price_yearly;
    return h("div", {}, h("p", {}, "الأسعار: ", h("b", {}, (pm ? dzd(pm) + " شهرياً" : "الشهري يُحدَّد قريباً") + " · " + (py ? dzd(py) + " سنوياً" : "السنوي يُحدَّد قريباً"))),
      cfg.pay_info ? payBox(cfg.pay_info, "ادفع للمنصة على") : null,
      h("label", {}, "الخطة", h("select", { id: "upPlan" }, h("option", { value: "monthly" }, "شهرية"), h("option", { value: "yearly" }, "سنوية"))),
      field("رقم عملية الدفع", "upRef", { maxlength: 80 }),
      h("button", { class: "btn primary", onclick: async () => {
        if (!pm && !py) return toast("لم تُحدَّد الأسعار بعد");
        const { error } = await sb.rpc("request_upgrade", { p_plan: $("#upPlan").value, p_ref: $("#upRef").value.trim() });
        if (error) return E(error); toast("أُرسل طلب الترقية. سيُفعَّل بعد التأكد من الدفع."); renderTeacher();
      } }, "طلب تفعيل النسخة المدفوعة"));
  }
  function planCard(cfg, premium, left, ups) {
    const fmt = (x) => Math.floor(x / 3600) + " س " + Math.floor((x % 3600) / 60) + " د", pend = (ups || []).find((u) => u.status === "pending");
    if (premium) { const d = daysLeft(tch.plan_until);
      return card("خطتي", h("p", {}, "✓ النسخة المدفوعة حتى ", h("b", {}, tch.plan_until)), d <= 7 ? h("p", { class: "pay" }, "تنتهي بعد " + d + " يوم. جدّد قبل انتهائها.") : null,
        pend ? h("p", { class: "hint" }, "طلب التجديد قيد المراجعة.") : upgradeForm(cfg)); }
    return card("خطتي", h("p", {}, "النسخة المجانية: تلميذ واحد في الحصة."),
      h("p", { class: "hint" }, left > 0 ? "تجربة الميزات التفاعلية للتلاميذ: متبقي " + fmt(left) + " من 4 ساعات عمل مع التلميذ." : "انتهت التجربة: الميزات التفاعلية للتلاميذ (الرسم والكتابة والأسئلة) ضمن النسخة المدفوعة 🔒"),
      pend ? h("p", { class: "pay" }, "طلب الترقية قيد المراجعة. سيُفعَّل بعد التأكد من الدفع.") : upgradeForm(cfg));
  }
  async function renderTeacher() {
    const [s, at, se, up] = await P([
      sb.from("subscriptions").select("*").eq("teacher_id", me.id).order("created_at", { ascending: false }),
      sb.from("attendance").select("*").eq("teacher_id", me.id).order("day", { ascending: false }).limit(80),
      sb.from("settings").select("*"),
      sb.from("upgrade_requests").select("*").eq("teacher_id", me.id).order("created_at", { ascending: false }).limit(3)]);
    const cfg = {}; (se.data || []).forEach((r) => (cfg[r.key] = r.value));
    const premium = !!(tch.plan_until && tch.plan_until >= today()), left = Math.max(0, 14400 - (tch.trial_seconds || 0));
    const subs = s.data || [], pend = subs.filter((x) => x.status === "pending"), act = subs.filter((x) => x.status === "active");
    const gross = sum(act, "amount_dzd");
    const soon = act.filter((x) => x.ends_on >= today() && daysLeft(x.ends_on) <= 5);
    const days = {}; (at.data || []).forEach((r) => { (days[r.day] = days[r.day] || []).push(r.student_name); });
    const link = location.origin + location.pathname + "?t=" + tch.room_code;
    const verify = async (tk) => { if (!tk) return null; const { data } = await sb.rpc("redeem_ticket", { p_ticket: tk }); return data || null; };
    const body = $("#dashBody"); body.replaceChildren(...[
      h("p", { class: "hint" }, "مرحباً " + me.full_name),
      planCard(cfg, premium, left, up.data),
      card("غرفتي الدائمة", h("p", { class: "bigcode" }, tch.room_code),
        h("p", { class: "hint" }, "هذا الرمز ثابت. التلاميذ المشتركون فقط (أو الجميع إن فعّلت الغرفة المفتوحة) يدخلون بحساباتهم."),
        h("label", {}, "جودة الفيديو", h("select", { id: "dQ" }, h("option", { value: "low" }, "منخفضة (موصى بها)"), h("option", { value: "mid" }, "متوسطة"), h("option", { value: "audio" }, "صوت فقط"))),
        h("button", { class: "btn primary", onclick: async () => {
          const r = await sb.from("teachers").select("*").eq("id", me.id).single(); if (r.data) tch = r.data;
          const plan = { premium: !!(tch.plan_until && tch.plan_until >= today()), used: tch.trial_seconds || 0, total: 14400,
            report: async (sec) => { const { data, error } = await sb.rpc("add_trial_seconds", { p_sec: sec }); if (error) throw error; return data; } };
          window.IRTAQY_APP.teacher(tch.room_code, me.full_name, $("#dQ").value, verify, plan);
        } }, "▶ ابدأ الحصة"),
        h("button", { class: "btn light", onclick: async () => { try { await navigator.clipboard.writeText(link); toast("تم نسخ رابط الدعوة"); } catch (e) { prompt("انسخ الرابط:", link); } } }, "نسخ رابط التسجيل للتلاميذ")),
      card("طلبات الاشتراك (" + pend.length + ")", pend.length ? pend.map((x) => h("div", { class: "rowx" },
        h("div", {}, h("b", {}, x.student_name), h("small", {}, x.months + " شهر · " + dzd(x.amount_dzd) + " · مرجع الدفع: " + (x.payment_ref || "—"))),
        h("button", { class: "btn primary sm", onclick: () => decide(x.id, true) }, "تأكيد الدفع"),
        h("button", { class: "btn light sm", onclick: () => decide(x.id, false) }, "رفض"))) : h("p", { class: "hint" }, "لا توجد طلبات.")),
      soon.length ? card("⚠️ اشتراكات تنتهي قريباً (" + soon.length + ")", soon.map((x) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, x.student_name), h("small", {}, "ينتهي بعد " + daysLeft(x.ends_on) + " يوم (" + x.ends_on + ")"))))) : null,
      card("المشتركون", act.length ? act.map((x) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, x.student_name), h("small", {}, (x.ends_on >= today() ? "ساري حتى " : "انتهى في ") + x.ends_on)))) : h("p", { class: "hint" }, "لا يوجد مشتركون بعد.")),
      card("اشتراكات تلاميذي", h("p", {}, "الاشتراكات الفعالة: ", h("b", {}, act.length), " · إجمالي ما حصّلته: ", h("b", {}, dzd(gross))),
        h("p", { class: "hint" }, "المنصة لا تخصم أي نسبة من اشتراكات تلاميذك.")),
      card("سجل الحضور", Object.keys(days).length ? Object.keys(days).slice(0, 10).map((d) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, d + " · " + days[d].length + " حاضر"), h("small", {}, days[d].join("، "))))) : h("p", { class: "hint" }, "لا يوجد حضور مسجل بعد.")),
      card("ملفي وبيانات الدفع", field("المادة", "pSub", { value: tch.subject || "" }), field("المستوى", "pLvl", { value: tch.level || "" }),
        field("سعر الشهر (دج)", "pPrice", { type: "number", value: tch.price_dzd }),
        ...payFields("pay", tch.payment_info, me.full_name),
        h("label", { class: "chk" }, h("input", { type: "checkbox", id: "pOpen", ...(tch.open_room ? { checked: "" } : {}) }), "غرفة مفتوحة لكل المسجلين (حصة تجريبية)"),
        h("button", { class: "btn dark", onclick: saveProfile }, "حفظ"))].filter(Boolean));
  }
  async function saveProfile() {
    const u = { subject: $("#pSub").value.trim(), level: $("#pLvl").value.trim(), price_dzd: Math.max(0, +$("#pPrice").value | 0), payment_info: payRead("pay"), open_room: $("#pOpen").checked };
    const { error } = await sb.from("teachers").update(u).eq("id", me.id); if (error) return E(error);
    Object.assign(tch, u); toast("تم الحفظ");
  }
  async function decide(id, ok) {
    if (ok && !confirm("هل وصلك المبلغ فعلاً؟ سيُفعَّل اشتراك التلميذ.")) return;
    const { error } = await sb.rpc("decide_subscription", { p_id: id, p_ok: ok }); if (error) return E(error); renderTeacher();
  }

  /* ---------- المدير ---------- */
  async function renderAdmin() {
    const [t, s, se, up, pr] = await P([sb.from("teachers").select("*, profiles(full_name)"),
      sb.from("subscriptions").select("*").order("created_at", { ascending: false }),
      sb.from("settings").select("*"), sb.from("upgrade_requests").select("*").order("created_at", { ascending: false }).limit(200), sb.rpc("admin_phones")]);
    const ph = {}; (Array.isArray(pr.data) ? pr.data : []).forEach((r) => (ph[r.uid] = r.phone));
    const cfg = {}; (se.data || []).forEach((r) => (cfg[r.key] = r.value)); const upAll = up.data || [], ups = upAll.filter((u) => u.status === "pending");
    if (t.error) return E(t.error);
    const teachers = t.data || [], subs = s.data || [], act = subs.filter((x) => x.status === "active");
    const by = (id) => { const a = act.filter((x) => x.teacher_id === id); return { n: a.length, gross: sum(a, "amount_dzd") }; };
    const rev = sum(upAll.filter((u) => u.status === "active"), "amount_dzd"), premN = teachers.filter((x) => x.plan_until && x.plan_until >= today()).length, name = (id) => { const x = teachers.find((y) => y.id === id); return x && x.profiles ? x.profiles.full_name : "—"; };
    const body = $("#dashBody"); body.replaceChildren(
      h("p", { class: "hint" }, "لوحة المدير · " + me.full_name),
      card("ملخص المنصة", h("p", {}, "الأساتذة: ", h("b", {}, teachers.length), " · المشتركون في النسخة المدفوعة: ", h("b", {}, premN)),
        h("p", {}, "اشتراكات التلاميذ الفعالة: ", h("b", {}, act.length)), h("p", {}, "إيرادات الترقيات المؤكدة: ", h("b", {}, dzd(rev)))),
      card("أسعار النسخة المدفوعة", field("السعر الشهري (دج)", "pM", { type: "number", value: cfg.price_monthly || "" }), field("السعر السنوي (دج)", "pY", { type: "number", value: cfg.price_yearly || "" }),
        ...payFields("pm", cfg.pay_info, me.full_name),
        h("button", { class: "btn dark", onclick: async () => {
          for (const [k, v] of [["price_monthly", $("#pM").value.trim()], ["price_yearly", $("#pY").value.trim()], ["pay_info", payRead("pm")]]) { const { error } = await sb.rpc("admin_set_setting", { p_key: k, p_value: v }); if (error) return E(error); }
          toast("تم حفظ الأسعار");
        } }, "حفظ الأسعار")),
      card("طلبات الترقية (" + ups.length + ")", ups.length ? ups.map((u) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, name(u.teacher_id)), h("small", {}, (u.plan === "yearly" ? "سنوية" : "شهرية") + " · " + dzd(u.amount_dzd) + " · مرجع: " + (u.payment_ref || "—"))),
        h("button", { class: "btn primary sm", onclick: async () => { if (!confirm("هل وصلك المبلغ؟")) return; const { error } = await sb.rpc("decide_upgrade", { p_id: u.id, p_ok: true }); if (error) return E(error); renderAdmin(); } }, "تأكيد"),
        h("button", { class: "btn light sm", onclick: async () => { const { error } = await sb.rpc("decide_upgrade", { p_id: u.id, p_ok: false }); if (error) return E(error); renderAdmin(); } }, "رفض"))) : h("p", { class: "hint" }, "لا توجد طلبات.")),
      ...teachers.map((x) => { const k = by(x.id);
        return card((x.profiles ? x.profiles.full_name : "أستاذ") + " · " + x.room_code,
          h("p", { class: "hint" }, [x.subject, x.level].filter(Boolean).join(" · ") + (ph[x.id] ? " · " + ph[x.id] : "")),
          h("p", { class: "hint" }, x.plan_until && x.plan_until >= today() ? "✓ مدفوعة حتى " + x.plan_until : "مجانية · التجربة المستعملة: " + Math.round((x.trial_seconds || 0) / 60) + " د"),
          h("p", {}, "اشتراكات تلاميذه الفعالة: " + k.n));
      }),
      card("آخر الاشتراكات", subs.slice(0, 15).map((x) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, (x.student_name || "—") + " ← " + name(x.teacher_id)), h("small", {}, dzd(x.amount_dzd) + " · " + x.status + " · " + (x.created_at || "").slice(0, 10))))))
    );
  }

  /* ---------- التلميذ ---------- */
  function joinRoom(code, tid) {
    window.IRTAQY_APP.student(code, me.full_name, async () => { const { data, error } = await sb.rpc("get_ticket", { p_teacher: tid }); if (error) throw error; return data; });
  }
  async function renderStudent() {
    const { data } = await withTimeout(sb.from("subscriptions").select("*, teachers(room_code, profiles(full_name))").eq("student_id", me.id).order("created_at", { ascending: false }), 15000);
    const subs = data || [], label = { pending: "بانتظار تأكيد الأستاذ", active: "فعال", rejected: "مرفوض" };
    const ending = subs.filter((x) => x.status === "active" && x.ends_on >= today() && daysLeft(x.ends_on) <= 5);
    const body = $("#dashBody"); body.replaceChildren(...[
      h("p", { class: "hint" }, "مرحباً " + me.full_name),
      ending.length ? card("⚠️ اشتراك ينتهي قريباً", ending.map((x) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, x.teachers && x.teachers.profiles ? x.teachers.profiles.full_name : "أستاذ"), h("small", {}, "ينتهي بعد " + daysLeft(x.ends_on) + " يوم")),
        h("button", { class: "btn primary sm", onclick: () => { $("#findCode").value = x.teachers.room_code; findTeacher(); $("#found").scrollIntoView({ behavior: "smooth" }); } }, "تجديد")))) : null,
      card("دليل الأساتذة", h("label", {}, "ابحث بالمادة أو الاسم أو المستوى", h("input", { id: "dirQ", oninput: renderDir, placeholder: "مثال: رياضيات" })), h("div", { id: "dirList" })),
      card("ابحث عن أستاذ", h("label", {}, "رمز غرفة الأستاذ", h("input", { id: "findCode", maxlength: 6, class: "codein", value: (inviteT || "").toUpperCase() })),
        h("button", { class: "btn dark", onclick: findTeacher }, "بحث"), h("div", { id: "found" })),
      card("اشتراكاتي", subs.length ? subs.map((x) => {
        const valid = x.status === "active" && x.ends_on >= today(), t = x.teachers;
        return h("div", { class: "rowx" }, h("div", {}, h("b", {}, t && t.profiles ? t.profiles.full_name : "أستاذ"),
          h("small", {}, (valid ? "فعال حتى " + x.ends_on : x.status === "active" ? "انتهى في " + x.ends_on : label[x.status]))),
          valid && h("button", { class: "btn primary sm", onclick: () => joinRoom(t.room_code, x.teacher_id) }, "دخول الحصة"));
      }) : h("p", { class: "hint" }, "لا توجد اشتراكات بعد."))].filter(Boolean));
    loadDir(); if (inviteT) findTeacher();
  }
  let dirData = [];
  async function loadDir() { const { data } = await sb.from("teachers").select("*, profiles(full_name)"); dirData = data || []; renderDir(); }
  function renderDir() {
    const box = $("#dirList"); if (!box) return; box.replaceChildren();
    const q = (($("#dirQ") && $("#dirQ").value) || "").trim().toLowerCase();
    const list = dirData.filter((t) => !q || [t.profiles && t.profiles.full_name, t.subject, t.level].join(" ").toLowerCase().includes(q)).slice(0, 30);
    if (!list.length) return void box.append(h("p", { class: "hint" }, dirData.length ? "لا نتائج." : "لا يوجد أساتذة بعد."));
    list.forEach((t) => box.append(h("div", { class: "rowx" }, h("div", {}, h("b", {}, t.profiles ? t.profiles.full_name : "أستاذ"), h("small", {}, ([t.subject, t.level].filter(Boolean).join(" · ") || "—") + " · " + dzd(t.price_dzd) + "/شهر")),
      h("button", { class: "btn light sm", onclick: () => { $("#findCode").value = t.room_code; findTeacher(); $("#found").scrollIntoView({ behavior: "smooth" }); } }, "عرض"))));
  }
  async function findTeacher() {
    const code = $("#findCode").value.trim().toUpperCase(), box = $("#found"); box.replaceChildren();
    const { data: t } = await sb.from("teachers").select("*, profiles(full_name)").eq("room_code", code).maybeSingle();
    if (!t) return toast("لا يوجد أستاذ بهذا الرمز");
    box.append(h("div", { class: "found" }, h("h3", {}, t.profiles.full_name), h("p", {}, [t.subject, t.level].filter(Boolean).join(" · ") || "—"),
      h("p", {}, "السعر: ", h("b", {}, dzd(t.price_dzd) + " / شهر")),
      payBox(t.payment_info, "ادفع للأستاذ على"),
      h("label", {}, "عدد الأشهر", h("select", { id: "fMonths" }, [1, 2, 3, 6].map((n) => h("option", { value: n }, n)))),
      field("رقم عملية الدفع أو ملاحظة", "fRef", { maxlength: 80 }),
      h("button", { class: "btn primary", onclick: async () => {
        const { error } = await sb.rpc("request_subscription", { p_teacher: t.id, p_months: +$("#fMonths").value, p_ref: $("#fRef").value.trim() });
        if (error) return E(error); toast("أُرسل طلبك. سيفعّل الأستاذ اشتراكك بعد استلام المبلغ."); renderStudent();
      } }, "أرسلت المبلغ، اطلب الاشتراك"),
      t.open_room && h("button", { class: "btn light", onclick: () => joinRoom(t.room_code, t.id) }, "دخول الغرفة المفتوحة")));
  }

  /* ---------- ربط ---------- */
  $("#btnAccount").onclick = () => authView("login");
  $("#authBack").onclick = () => go("home");
  $("#btnLogout").onclick = async () => { await sb.auth.signOut(); location.href = location.pathname; };
  $("#btnQuick").onclick = () => go("home");
  sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") { recovering = true; newPassView(); } });
  sb.auth.getSession().then(({ data: { session } }) => { if (recovering) return; if (session) boot(); else if (inviteT) authView("register"); });
})();
