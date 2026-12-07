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
  const MSG = { "Invalid login credentials": "البريد أو كلمة السر غير صحيحة", "pending exists": "لديك طلب قيد الانتظار", "no access": "لا يوجد اشتراك فعال", "User already registered": "هذا البريد مسجل مسبقاً" };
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
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname, data: { full_name, phone: $("#aPhone").value.trim(), role: $("#aRole").value } } });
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
    go("dash"); me.role === "admin" ? renderAdmin() : me.role === "teacher" ? renderTeacher() : renderStudent();
  }
  const daysLeft = (d) => Math.ceil((new Date(d) - new Date(today())) / 864e5);
  const card = (title, ...kids) => h("section", { class: "card" }, h("h3", {}, title), ...kids);

  function upgradeForm(cfg) {
    const pm = +cfg.price_monthly, py = +cfg.price_yearly;
    return h("div", {}, h("p", {}, "الأسعار: ", h("b", {}, (pm ? dzd(pm) + " شهرياً" : "الشهري يُحدَّد قريباً") + " · " + (py ? dzd(py) + " سنوياً" : "السنوي يُحدَّد قريباً"))),
      cfg.pay_info ? h("p", { class: "pay" }, "ادفع على: " + cfg.pay_info) : null,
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
      h("p", { class: "hint" }, left > 0 ? "تجربة رسم التلاميذ وكتابتهم: متبقي " + fmt(left) + " من 4 ساعات عمل مع التلميذ." : "انتهت التجربة: رسم التلاميذ وكتابتهم ضمن النسخة المدفوعة 🔒"),
      pend ? h("p", { class: "pay" }, "طلب الترقية قيد المراجعة. سيُفعَّل بعد التأكد من الدفع.") : upgradeForm(cfg));
  }
  async function renderTeacher() {
    const [s, f, at, se, up] = await Promise.all([
      sb.from("subscriptions").select("*").eq("teacher_id", me.id).order("created_at", { ascending: false }),
      sb.from("fee_settlements").select("*").eq("teacher_id", me.id),
      sb.from("attendance").select("*").eq("teacher_id", me.id).order("day", { ascending: false }).limit(80),
      sb.from("settings").select("*"),
      sb.from("upgrade_requests").select("*").eq("teacher_id", me.id).order("created_at", { ascending: false }).limit(3)]);
    const cfg = {}; (se.data || []).forEach((r) => (cfg[r.key] = r.value));
    const premium = !!(tch.plan_until && tch.plan_until >= today()), left = Math.max(0, 14400 - (tch.trial_seconds || 0));
    const subs = s.data || [], pend = subs.filter((x) => x.status === "pending"), act = subs.filter((x) => x.status === "active");
    const gross = sum(act, "amount_dzd"), fee = sum(act, "fee_dzd"), paid = sum(f.data || [], "amount_dzd");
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
      card("الحسابات", h("p", {}, "إجمالي الاشتراكات المؤكدة: ", h("b", {}, dzd(gross))),
        h("p", {}, "نسبة المنصة " + tch.fee_pct + "%: ", h("b", {}, dzd(fee))),
        h("p", {}, "ما سددته للمنصة: ", h("b", {}, dzd(paid))),
        h("p", {}, "المتبقي عليك: ", h("b", {}, dzd(fee - paid)))),
      card("سجل الحضور", Object.keys(days).length ? Object.keys(days).slice(0, 10).map((d) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, d + " · " + days[d].length + " حاضر"), h("small", {}, days[d].join("، "))))) : h("p", { class: "hint" }, "لا يوجد حضور مسجل بعد.")),
      card("ملفي وبيانات الدفع", field("المادة", "pSub", { value: tch.subject || "" }), field("المستوى", "pLvl", { value: tch.level || "" }),
        field("سعر الشهر (دج)", "pPrice", { type: "number", value: tch.price_dzd }),
        field("بيانات الدفع (رقم بريدي موب RIP أو CCP أو غيره)", "pPay", { value: tch.payment_info || "" }),
        h("label", { class: "chk" }, h("input", { type: "checkbox", id: "pOpen", ...(tch.open_room ? { checked: "" } : {}) }), "غرفة مفتوحة لكل المسجلين (حصة تجريبية)"),
        h("button", { class: "btn dark", onclick: saveProfile }, "حفظ"))].filter(Boolean));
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

  /* ---------- المدير ---------- */
  async function renderAdmin() {
    const [t, s, f, se, up] = await Promise.all([sb.from("teachers").select("*, profiles(full_name, phone)"),
      sb.from("subscriptions").select("*").order("created_at", { ascending: false }), sb.from("fee_settlements").select("*"),
      sb.from("settings").select("*"), sb.from("upgrade_requests").select("*").order("created_at", { ascending: false }).limit(30)]);
    const cfg = {}; (se.data || []).forEach((r) => (cfg[r.key] = r.value)); const ups = (up.data || []).filter((u) => u.status === "pending");
    if (t.error) return E(t.error);
    const teachers = t.data || [], subs = s.data || [], sets = f.data || [], act = subs.filter((x) => x.status === "active");
    const by = (id) => { const a = act.filter((x) => x.teacher_id === id), fee = sum(a, "fee_dzd"), paid = sum(sets.filter((x) => x.teacher_id === id), "amount_dzd"); return { n: a.length, gross: sum(a, "amount_dzd"), fee, paid, bal: fee - paid }; };
    const tot = { gross: sum(act, "amount_dzd"), fee: sum(act, "fee_dzd"), paid: sum(sets, "amount_dzd") }, name = (id) => { const x = teachers.find((y) => y.id === id); return x && x.profiles ? x.profiles.full_name : "—"; };
    const body = $("#dashBody"); body.replaceChildren(
      h("p", { class: "hint" }, "لوحة المدير · " + me.full_name),
      card("ملخص المنصة", h("p", {}, "الأساتذة: ", h("b", {}, teachers.length), " · الاشتراكات الفعالة: ", h("b", {}, act.length)),
        h("p", {}, "إجمالي الاشتراكات: ", h("b", {}, dzd(tot.gross))), h("p", {}, "نسبة المنصة المستحقة: ", h("b", {}, dzd(tot.fee))),
        h("p", {}, "ما سُدِّد لك: ", h("b", {}, dzd(tot.paid))), h("p", {}, "المتبقي لك على الأساتذة: ", h("b", {}, dzd(tot.fee - tot.paid)))),
      card("أسعار النسخة المدفوعة", field("السعر الشهري (دج)", "pM", { type: "number", value: cfg.price_monthly || "" }), field("السعر السنوي (دج)", "pY", { type: "number", value: cfg.price_yearly || "" }),
        field("بيانات الدفع (RIP أو CCP)", "pP", { value: cfg.pay_info || "" }),
        h("button", { class: "btn dark", onclick: async () => {
          for (const [k, id] of [["price_monthly", "#pM"], ["price_yearly", "#pY"], ["pay_info", "#pP"]]) { const { error } = await sb.rpc("admin_set_setting", { p_key: k, p_value: $(id).value.trim() }); if (error) return E(error); }
          toast("تم حفظ الأسعار");
        } }, "حفظ الأسعار")),
      card("طلبات الترقية (" + ups.length + ")", ups.length ? ups.map((u) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, name(u.teacher_id)), h("small", {}, (u.plan === "yearly" ? "سنوية" : "شهرية") + " · " + dzd(u.amount_dzd) + " · مرجع: " + (u.payment_ref || "—"))),
        h("button", { class: "btn primary sm", onclick: async () => { if (!confirm("هل وصلك المبلغ؟")) return; const { error } = await sb.rpc("decide_upgrade", { p_id: u.id, p_ok: true }); if (error) return E(error); renderAdmin(); } }, "تأكيد"),
        h("button", { class: "btn light sm", onclick: async () => { const { error } = await sb.rpc("decide_upgrade", { p_id: u.id, p_ok: false }); if (error) return E(error); renderAdmin(); } }, "رفض"))) : h("p", { class: "hint" }, "لا توجد طلبات.")),
      ...teachers.map((x) => { const k = by(x.id);
        return card((x.profiles ? x.profiles.full_name : "أستاذ") + " · " + x.room_code,
          h("p", { class: "hint" }, [x.subject, x.level].filter(Boolean).join(" · ") + (x.profiles && x.profiles.phone ? " · " + x.profiles.phone : "")),
          h("p", { class: "hint" }, x.plan_until && x.plan_until >= today() ? "✓ مدفوعة حتى " + x.plan_until : "مجانية · التجربة المستعملة: " + Math.round((x.trial_seconds || 0) / 60) + " د"),
          h("p", {}, "فعالة: " + k.n + " · الإجمالي: " + dzd(k.gross)), h("p", {}, "نسبتك: " + dzd(k.fee) + " · سدّد: " + dzd(k.paid) + " · المتبقي: ", h("b", {}, dzd(k.bal))),
          h("label", {}, "نسبة المنصة % (تسري على الاشتراكات الجديدة)", h("input", { type: "number", min: 0, max: 100, id: "fee-" + x.id, value: x.fee_pct })),
          h("div", { class: "rowx" }, h("button", { class: "btn dark sm", onclick: async () => {
            const { error } = await sb.rpc("admin_set_fee", { p_teacher: x.id, p_pct: +$("#fee-" + x.id).value | 0 }); if (error) return E(error); toast("تم حفظ النسبة"); } }, "حفظ النسبة"),
            h("button", { class: "btn primary sm", onclick: async () => {
              const v = +prompt("المبلغ الذي سدّده الأستاذ (دج):") | 0; if (v <= 0) return; const note = prompt("ملاحظة (اختياري):") || "";
              const { error } = await sb.from("fee_settlements").insert({ teacher_id: x.id, amount_dzd: v, note }); if (error) return E(error); toast("سُجِّلت التسوية"); renderAdmin(); } }, "تسجيل تسوية")));
      }),
      card("آخر الاشتراكات", subs.slice(0, 15).map((x) => h("div", { class: "rowx" }, h("div", {}, h("b", {}, (x.student_name || "—") + " ← " + name(x.teacher_id)), h("small", {}, dzd(x.amount_dzd) + " · " + x.status + " · " + (x.created_at || "").slice(0, 10))))))
    );
  }

  /* ---------- التلميذ ---------- */
  function joinRoom(code, tid) {
    window.IRTAQY_APP.student(code, me.full_name, async () => { const { data, error } = await sb.rpc("get_ticket", { p_teacher: tid }); if (error) throw error; return data; });
  }
  async function renderStudent() {
    const { data } = await sb.from("subscriptions").select("*, teachers(room_code, profiles(full_name))").eq("student_id", me.id).order("created_at", { ascending: false });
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
