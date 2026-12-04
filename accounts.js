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
  if (!(C.SUPABASE_URL && C.SUPABASE_KEY && window.supabase)) { $("#btnAccount").hidden = true; $("#acctNote").hidden = false; return; }

  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);
  const MSG = { "Invalid login credentials": "البريد أو كلمة السر غير صحيحة", "pending exists": "لديك طلب قيد الانتظار عند هذا الأستاذ", "no access": "لا يوجد اشتراك فعال", "User already registered": "هذا البريد مسجل مسبقاً" };
  const E = (e) => toast(MSG[e && e.message] || (e && e.message) || "حدث خطأ");
  const dzd = (n) => (n || 0).toLocaleString("en-US") + " دج";
  const sum = (a, k) => a.reduce((t, x) => t + (x[k] || 0), 0);
  const today = () => new Date().toISOString().slice(0, 10);
  const field = (label, id, o = {}) => h("label", {}, label, h("input", { id, ...o }));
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
      field("كلمة السر (6 أحرف على الأقل)", "aPass", { type: "password", autocomplete: reg ? "new-password" : "current-password" }),
      h("button", { class: "btn primary", onclick: () => submitAuth(reg) }, reg ? "إنشاء الحساب" : "دخول"),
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
      field("كلمة السر الجديدة (6 أحرف على الأقل)", "aPass", { type: "password", autocomplete: "new-password" }),
      h("button", { class: "btn primary", onclick: async () => {
        const password = $("#aPass").value; if (password.length < 6) return toast("كلمة السر قصيرة");
        const { error } = await sb.auth.updateUser({ password }); if (error) return E(error);
        toast("تم تغيير كلمة السر ✓"); recovering = false; history.replaceState(null, "", location.pathname); boot();
      } }, "حفظ")]);
  }
  async function submitAuth(reg) {
    const email = $("#aEmail").value.trim(), password = $("#aPass").value;
    if (!email || password.length < 6) return toast("أدخل بريداً صحيحاً وكلمة سر من 6 أحرف أو أكثر");
    if (reg) {
      const full_name = $("#aName").value.trim(); if (!full_name) return toast("اكتب اسمك");
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name, phone: $("#aPhone").value.trim(), role: $("#aRole").value } } });
      if (error) return E(error);
      if (!data.session) return toast("تم إنشاء الحساب. افتح بريدك لتأكيده ثم سجّل الدخول.");
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) return E(error);
    }
    boot();
  }

  /* ---------- اللوحة ---------- */
  async function boot() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return go("home");
    const p = await sb.from("profiles").select("*").eq("id", session.user.id).single();
    if (p.error) return E(p.error);
    me = p.data;
    if (me.role === "teacher") { const t = await sb.from("teachers").select("*").eq("id", me.id).single(); if (t.error) return E(t.error); tch = t.data; }
    go("dash"); me.role === "teacher" ? renderTeacher() : renderStudent();
  }
  const card = (title, ...kids) => h("section", { class: "card" }, h("h3", {}, title), ...kids);

  async function renderTeacher() {
    const [s, f] = await Promise.all([
      sb.from("subscriptions").select("*").eq("teacher_id", me.id).order("created_at", { ascending: false }),
      sb.from("fee_settlements").select("*").eq("teacher_id", me.id)]);
    const subs = s.data || [], pend = subs.filter((x) => x.status === "pending"), act = subs.filter((x) => x.status === "active");
    const gross = sum(act, "amount_dzd"), fee = sum(act, "fee_dzd"), paid = sum(f.data || [], "amount_dzd");
    const link = location.origin + location.pathname + "?t=" + tch.room_code;
    const verify = async (tk) => { if (!tk) return null; const { data } = await sb.rpc("redeem_ticket", { p_ticket: tk }); return data || null; };
    const body = $("#dashBody"); body.replaceChildren(
      h("p", { class: "hint" }, "مرحباً " + me.full_name),
      card("غرفتي الدائمة", h("p", { class: "bigcode" }, tch.room_code),
        h("p", { class: "hint" }, "هذا الرمز ثابت. التلاميذ المشتركون فقط (أو الجميع إن فعّلت الغرفة المفتوحة) يدخلون بحساباتهم."),
        h("label", {}, "جودة الفيديو", h("select", { id: "dQ" }, h("option", { value: "low" }, "منخفضة (موصى بها)"), h("option", { value: "mid" }, "متوسطة"), h("option", { value: "audio" }, "صوت فقط"))),
        h("button", { class: "btn primary", onclick: () => window.IRTAQY_APP.teacher(tch.room_code, me.full_name, $("#dQ").value, verify) }, "▶ ابدأ الحصة"),
        h("button", { class: "btn light", onclick: async () => { try { await navigator.clipboard.writeText(link); toast("تم نسخ رابط الدعوة"); } catch (e) { prompt("انسخ الرابط:", link); } } }, "نسخ رابط التسجيل للتلاميذ")),
      card("طلبات الاشتراك (" + pend.length + ")", pend.length ? pend.map((x) => h("div", { class: "rowx" },
        h("div", {}, h("b", {}, x.student_name), h("small", {}, x.months + " شهر · " + dzd(x.amount_dzd) + " · مرجع الدفع: " + (x.payment_ref || "—"))),
        h("button", { class: "btn primary sm", onclick: () => decide(x.id, true) }, "تأكيد الدفع"),
        h("button", { class: "btn light sm", onclick: () => decide(x.id, false) }, "رفض"))) : h("p", { class: "hint" }, "لا توجد طلبات.")),
      card("المشتركون", act.length ? act.map((x) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, x.student_name), h("small", {}, (x.ends_on >= today() ? "ساري حتى " : "انتهى في ") + x.ends_on)))) : h("p", { class: "hint" }, "لا يوجد مشتركون بعد.")),
      card("الحسابات", h("p", {}, "إجمالي الاشتراكات المؤكدة: ", h("b", {}, dzd(gross))),
        h("p", {}, "نسبة المنصة " + tch.fee_pct + "%: ", h("b", {}, dzd(fee))),
        h("p", {}, "ما سددته للمنصة: ", h("b", {}, dzd(paid))),
        h("p", {}, "المتبقي عليك: ", h("b", {}, dzd(fee - paid)))),
      card("ملفي وبيانات الدفع", field("المادة", "pSub", { value: tch.subject || "" }), field("المستوى", "pLvl", { value: tch.level || "" }),
        field("سعر الشهر (دج)", "pPrice", { type: "number", value: tch.price_dzd }),
        field("بيانات الدفع (رقم بريدي موب RIP أو CCP أو غيره)", "pPay", { value: tch.payment_info || "" }),
        h("label", { class: "chk" }, h("input", { type: "checkbox", id: "pOpen", ...(tch.open_room ? { checked: "" } : {}) }), "غرفة مفتوحة لكل المسجلين (حصة تجريبية)"),
        h("button", { class: "btn dark", onclick: saveProfile }, "حفظ")));
  }
  async function saveProfile() {
    const u = { subject: $("#pSub").value.trim(), level: $("#pLvl").value.trim(), price_dzd: Math.max(0, +$("#pPrice").value | 0), payment_info: $("#pPay").value.trim(), open_room: $("#pOpen").checked };
    const { error } = await sb.from("teachers").update(u).eq("id", me.id); if (error) return E(error);
    Object.assign(tch, u); toast("تم الحفظ");
  }
  async function decide(id, ok) {
    if (ok && !confirm("هل وصلك المبلغ فعلاً؟ سيُفعَّل اشتراك التلميذ.")) return;
    const { error } = await sb.rpc("decide_subscription", { p_id: id, p_ok: ok }); if (error) return E(error); renderTeacher();
  }

  /* ---------- التلميذ ---------- */
  function joinRoom(code, tid) {
    window.IRTAQY_APP.student(code, me.full_name, async () => { const { data, error } = await sb.rpc("get_ticket", { p_teacher: tid }); if (error) throw error; return data; });
  }
  async function renderStudent() {
    const { data } = await sb.from("subscriptions").select("*, teachers(room_code, profiles(full_name))").eq("student_id", me.id).order("created_at", { ascending: false });
    const subs = data || [], label = { pending: "بانتظار تأكيد الأستاذ", active: "فعال", rejected: "مرفوض" };
    const body = $("#dashBody"); body.replaceChildren(
      h("p", { class: "hint" }, "مرحباً " + me.full_name),
      card("ابحث عن أستاذ", h("label", {}, "رمز غرفة الأستاذ", h("input", { id: "findCode", maxlength: 6, class: "codein", value: (inviteT || "").toUpperCase() })),
        h("button", { class: "btn dark", onclick: findTeacher }, "بحث"), h("div", { id: "found" })),
      card("اشتراكاتي", subs.length ? subs.map((x) => {
        const valid = x.status === "active" && x.ends_on >= today(), t = x.teachers;
        return h("div", { class: "rowx" }, h("div", {}, h("b", {}, t && t.profiles ? t.profiles.full_name : "أستاذ"),
          h("small", {}, (valid ? "فعال حتى " + x.ends_on : x.status === "active" ? "انتهى في " + x.ends_on : label[x.status]))),
          valid && h("button", { class: "btn primary sm", onclick: () => joinRoom(t.room_code, x.teacher_id) }, "دخول الحصة"));
      }) : h("p", { class: "hint" }, "لا توجد اشتراكات بعد.")));
    if (inviteT) findTeacher();
  }
  async function findTeacher() {
    const code = $("#findCode").value.trim().toUpperCase(), box = $("#found"); box.replaceChildren();
    const { data: t } = await sb.from("teachers").select("*, profiles(full_name)").eq("room_code", code).maybeSingle();
    if (!t) return toast("لا يوجد أستاذ بهذا الرمز");
    box.append(h("div", { class: "found" }, h("h3", {}, t.profiles.full_name), h("p", {}, [t.subject, t.level].filter(Boolean).join(" · ") || "—"),
      h("p", {}, "السعر: ", h("b", {}, dzd(t.price_dzd) + " / شهر")),
      h("p", { class: "pay" }, "ادفع للأستاذ على: " + (t.payment_info || "اسأل الأستاذ عن طريقة الدفع")),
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
