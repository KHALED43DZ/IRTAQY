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
    hand: false, ended: false, wake: null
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
  function safePlay(v) { const p = v.play(); if (p && p.catch) p.catch(() => { $("#tapPlay").hidden = false; }); }
  function setStatus(level) { const s = $("#status"); s.classList.toggle("ok", level === "ok"); s.classList.toggle("warn", level === "warn"); }
  function cleanup(url) {
    S.ended = true; clearInterval(S.pingT);
    try { S.local && S.local.getTracks().forEach((t) => t.stop()); } catch (e) {}
    try { S.peer && S.peer.destroy(); } catch (e) {}
    try { S.wake && S.wake.release(); } catch (e) {}
    location.href = url || location.pathname;
  }

  /* ---------- الدردشة والتبويبات ---------- */
  function setTab(t) {
    tab = t;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("sel", b.dataset.tab === t));
    $("#panelChat").hidden = t !== "chat"; $("#panelPeople").hidden = t !== "people";
    if (t === "chat") { unread = 0; $("#badge").hidden = true; }
  }
  function addChat(m, isSys) {
    const box = $("#chatLog");
    box.append(isSys ? h("div", { class: "sys", text: m }) : h("div", { class: "msg" }, h("b", { text: m.name + ": " }), h("span", { text: m.text })));
    box.scrollTop = box.scrollHeight;
    if (!isSys && tab !== "chat") { unread++; const b = $("#badge"); b.textContent = unread; b.hidden = false; }
  }
  const sys = (t) => addChat(t, true);
  function broadcast(m) { S.students.forEach((st) => { try { if (st.conn.open) st.conn.send(m); } catch (e) {} }); }

  /* ---------- مقاطع المشاركين ---------- */
  function nameOf(id) {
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
    const v = t.querySelector("video"); v.srcObject = stream; safePlay(v);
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
  function updatePageUI() {
    const b = S.board; if (!b) return;
    $("#pageChip").textContent = (b.pi + 1) + "/" + b.pages.length;
    if (S.role === "teacher") {
      $("#btnPrev").disabled = b.pi === 0; $("#btnNext").disabled = b.pi >= b.pages.length - 1;
      $("#btnNoBg").hidden = !b.page.bg;
    }
  }
  function pickImage(file) {
    if (!file) return;
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1280 / Math.max(im.width, im.height));
      const c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      S.board.setBg(c.toDataURL("image/jpeg", 0.72)); toast("تمت إضافة الخلفية");
    };
    im.onerror = () => toast("تعذر قراءة هذه الصورة");
    im.src = url;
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

  /* ---------- أدوات السبورة (الأستاذ) ---------- */
  function initTools() {
    const tb = $("#toolbar"); let color = "#111827", width = 14, eraser = false;
    const apply = () => S.board.setTool(eraser ? "erase" : color, eraser ? 60 : width);
    const mark = () => {
      tb.querySelectorAll("[data-c]").forEach((b) => b.classList.toggle("sel", !eraser && b.dataset.c === color));
      tb.querySelectorAll("[data-w]").forEach((b) => b.classList.toggle("sel", !eraser && +b.dataset.w === width));
      $("#btnEraser").classList.toggle("sel", eraser);
    };
    tb.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { color = b.dataset.c; eraser = false; mark(); apply(); }));
    tb.querySelectorAll("[data-w]").forEach((b) => (b.onclick = () => { width = +b.dataset.w; eraser = false; mark(); apply(); }));
    $("#btnEraser").onclick = () => { eraser = !eraser; mark(); apply(); };
    $("#btnUndo").onclick = () => S.board.undo();
    $("#btnClear").onclick = () => { if (confirm("مسح رسم هذه الصفحة؟")) S.board.clear(); };
    $("#btnPrev").onclick = () => S.board.go(S.board.pi - 1);
    $("#btnNext").onclick = () => S.board.go(S.board.pi + 1);
    $("#btnAddPage").onclick = () => { S.board.addPage(); toast("صفحة جديدة"); };
    $("#btnBg").onclick = () => $("#bgFile").click();
    $("#bgFile").onchange = (e) => { pickImage(e.target.files[0]); e.target.value = ""; };
    $("#btnNoBg").onclick = () => S.board.setBg(null);
    $("#btnPan").onclick = () => { const on = !S.board.panMode; S.board.setPanMode(on); $("#btnPan").classList.toggle("sel", on); toast(on ? "الإصبع الواحد يحرك السبورة" : "الإصبع الواحد يرسم"); };
    $("#btnPen").onclick = () => { const on = !S.board.penOnly; S.board.setPenOnly(on); $("#btnPen").classList.toggle("sel", on); toast(on ? "الرسم بالقلم فقط، واللمس للتمرير" : "الرسم باللمس مفعّل"); };
    mark(); apply();
  }

  function enterRoom() {
    show("room"); document.body.dataset.role = S.role;
    $("#codeText").textContent = S.code;
    S.board = new IrtaqyBoard($("#board"), { editable: S.role === "teacher", onEvent: (m) => broadcast(m), onChange: updatePageUI, onView: () => { $("#zReset").hidden = !S.board || S.board.k === 1; } });
    if (S.role === "teacher") {
      initTools(); setTab("people");
      const v = $("#mainVideo"); v.muted = true;
      if (S.local && S.local.getTracks().length) { v.srcObject = S.local; safePlay(v); }
      $("#pip").classList.toggle("novid", !(S.local && S.local.getVideoTracks().length));
      $("#pipLabel").textContent = "أنت";
      if (!S.local) { $("#btnMic").disabled = true; $("#btnCam").disabled = true; }
      if (!S.local || !S.local.getVideoTracks().length) $("#btnFlip").hidden = true;
      sys("الحصة جاهزة. شارك الرمز " + S.code + " مع تلاميذك.");
    } else { setTab("chat"); }
    updatePageUI(); renderPeople(); keepAwake(); window.scrollTo(0, 0);
  }

  /* ---------- قائمة التلاميذ ---------- */
  function renderPeople() {
    const box = $("#studentList"); box.replaceChildren();
    if (S.role === "teacher") {
      $("#count").textContent = S.students.size;
      if (!S.students.size) { box.append(h("p", { class: "muted", text: "لا يوجد تلاميذ بعد. أرسل لهم رمز الحصة." })); return; }
      [...S.students.entries()].sort((a, b) => b[1].hand - a[1].hand).forEach(([id, st]) => {
        box.append(h("div", { class: "row" + (st.hand ? " hand" : "") },
          h("span", { class: "nm", text: (st.hand ? "✋ " : "") + st.name }),
          h("button", { class: "chip" + (st.mic ? " on" : ""), title: "المايك", onclick: () => setPerm(id, "mic"), text: "🎤" }),
          h("button", { class: "chip" + (st.cam ? " on" : ""), title: "الكاميرا", onclick: () => setPerm(id, "cam"), text: "📷" }),
          h("button", { class: "chip danger", title: "إخراج", onclick: () => kick(id), text: "✕" })));
      });
    } else {
      $("#count").textContent = S.roster.length;
      if (!S.roster.length) box.append(h("p", { class: "muted", text: "أنت وحدك مع الأستاذ حالياً." }));
      S.roster.forEach((r) => box.append(h("div", { class: "row" }, h("span", { class: "nm", text: r.name }))));
    }
  }
  function rosterList() { return [...S.students.entries()].map(([id, s]) => ({ id, name: s.name })); }
  function broadcastRoster() { broadcast({ t: "roster", list: rosterList() }); }
  function setPerm(id, key) {
    const st = S.students.get(id); if (!st) return;
    st[key] = !st[key]; if (st.mic || st.cam) st.hand = false;
    try { st.conn.send({ t: "perm", mic: st.mic, cam: st.cam }); } catch (e) {}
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
    removeTile(id); broadcastRoster(); renderPeople();
    if (!silent) sys(st.name + " غادر الحصة");
  }

  /* ================== الأستاذ ================== */
  async function startTeacher() {
    const name = $("#tName").value.trim();
    if (!name) return homeErr("اكتب اسمك أولاً.");
    if (!navigator.mediaDevices || !window.Peer) return homeErr("المتصفح لا يدعم الاتصال المباشر أو أن الإنترنت غير متاح لتحميل المكتبات.");
    homeErr(""); busy(true);
    S.role = "teacher"; S.name = name;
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
    S.code = S.fixed ? S.fixed.code : genCode();
    const peer = new Peer((S.fixed ? "irtaqy-r-" : C.ID_PREFIX) + S.code, peerOpts());
    S.peer = peer;
    peer.on("open", () => { setStatus("ok"); enterRoom(); });
    peer.on("connection", onStudentConn);
    peer.on("call", onIncomingCall);
    peer.on("disconnected", () => { setStatus("bad"); try { peer.reconnect(); } catch (e) {} });
    peer.on("error", (err) => {
      if (S.fixed && $("#room").hidden) { try { peer.destroy(); } catch (e) {} S.fixed = null; show("dash"); return toast(err.type === "unavailable-id" ? "غرفتك مفتوحة في جهاز أو نافذة أخرى." : "تعذر الاتصال بالخادم (" + err.type + ")."); }
      if (err.type === "unavailable-id" && tries < 5) { peer.destroy(); return openTeacherPeer(tries + 1); }
      if ($("#room").hidden) { busy(false); homeErr("تعذر الاتصال بالخادم (" + err.type + "). تحقق من الإنترنت وأعد المحاولة."); }
      else toast("مشكلة في الاتصال: " + err.type);
    });
  }
  function onStudentConn(conn) {
    const onData = (m) => {
      if (!m || typeof m !== "object") return;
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
        if (S.students.size >= C.MAX_STUDENTS) { try { conn.send({ t: "full" }); } catch (e) {} setTimeout(() => conn.close(), 500); return; }
        const name = String(m.name || "تلميذ").slice(0, 30);
        S.students.set(conn.peer, { conn, name, sid, mic: false, cam: false, hand: false });
        conn.send({ t: "welcome", teacher: S.name, state: S.board.serialize(), roster: rosterList() });
        if (S.local && S.local.getTracks().length) {
          S.outCalls.set(conn.peer, S.peer.call(conn.peer, S.local, { metadata: { kind: "teacher" } }));
        }
        broadcastRoster(); renderPeople(); sys(name + " انضم إلى الحصة");
      } else if (!st) { return; }
      else if (m.t === "hand") { st.hand = !!m.on; renderPeople(); if (st.hand) toast("✋ " + st.name + " يرفع يده"); }
      else if (m.t === "chat") {
        const text = String(m.text || "").slice(0, 300); if (!text) return;
        const msg = { t: "chat", name: st.name, text }; broadcast(msg); addChat(msg);
      }
    };
    conn.on("data", onData);
    conn.on("close", () => dropStudent(conn.peer));
    conn.on("error", () => dropStudent(conn.peer));
  }
  async function flipCamera() {
    if (!S.local || !S.local.getVideoTracks().length) return toast("الكاميرا غير متاحة");
    const next = S.facing === "user" ? "environment" : "user", Q = C.QUALITY[S.quality] || C.QUALITY.low;
    let ns;
    try {
      ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: next }, width: { ideal: Q.width }, height: { ideal: Q.height }, frameRate: { ideal: Q.frameRate } } });
    } catch (e) { return toast("تعذر تبديل الكاميرا"); }
    S.facing = next;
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
      clearTiles(); stopLocal(); $("#btnSelfMic").hidden = true; $("#permNote").hidden = true;
      setTimeout(() => { if (!S.ended) connectStudent(true); }, 1500 * S.attempts);
    } else if (!S.board) { fail("تعذر الاتصال بالحصة."); }
    else if (confirm("تعذرت إعادة الاتصال بالأستاذ. هل تريد المحاولة مجدداً؟")) { S.attempts = 0; connectStudent(true); }
    else cleanup();
  }
  function onTeacherData(m) {
    if (!m || typeof m !== "object") return;
    switch (m.t) {
      case "welcome":
        S.attempts = 0; S.roster = (m.roster || []).filter((r) => r.id !== S.peer.id);
        if (!S.board) enterRoom();
        S.board.load(m.state); setStatus("ok"); renderPeople();
        S.hand = false; $("#btnHand").textContent = "✋ رفع اليد";
        sys("انضممت إلى حصة " + (m.teacher || "الأستاذ"));
        break;
      case "pong": {
        const ms = Date.now() - m.ts; $("#rtt").textContent = ms + "ms";
        setStatus(ms < 700 ? "ok" : "warn"); break;
      }
      case "b": case "m": case "e": case "clear": case "undo": case "page": case "addpage": case "bg":
        S.board && S.board.apply(m); break;
      case "roster":
        S.roster = (m.list || []).filter((r) => r.id !== S.peer.id);
        [...S.tiles.keys()].forEach((id) => { if (!S.roster.some((r) => r.id === id)) removeTile(id); });
        renderPeople(); callPeers(); break;
      case "react": showReact(m.e); break;
      case "perm": applyPerm(!!m.mic, !!m.cam); break;
      case "chat": addChat({ name: String(m.name || ""), text: String(m.text || "") }); break;
      case "denied": fail("لا يملك حسابك اشتراكاً فعالاً مع هذا الأستاذ."); break;
      case "full": fail("الحصة ممتلئة (الحد الأقصى " + C.MAX_STUDENTS + " تلاميذ)."); break;
      case "kick": S.ended = true; alert("تم إخراجك من الحصة من طرف الأستاذ."); cleanup(); break;
      case "end": S.ended = true; alert("أنهى الأستاذ الحصة. شكراً لك."); cleanup(); break;
    }
  }
  function stopLocal() {
    S.outCalls.forEach((c) => { try { c.close(); } catch (e) {} }); S.outCalls.clear();
    if (S.local) { S.local.getTracks().forEach((t) => t.stop()); S.local = null; }
  }
  async function applyPerm(mic, cam) {
    stopLocal();
    S.hand = false; $("#btnHand").textContent = "✋ رفع اليد";
    if (!mic && !cam) { $("#btnSelfMic").hidden = true; $("#permNote").hidden = true; toast("تم إلغاء إذن المشاركة"); return; }
    try {
      S.local = await navigator.mediaDevices.getUserMedia({
        audio: mic ? AUDIO : false,
        video: cam ? { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 12 }, facingMode: "user" } : false });
    } catch (e) { toast("تعذر تشغيل المايك أو الكاميرا. تحقق من أذونات المتصفح."); return; }
    $("#permNote").textContent = "سمح لك الأستاذ بالمشاركة" + (mic ? " 🎤" : "") + (cam ? " 📷" : "");
    $("#permNote").hidden = false; $("#btnSelfMic").hidden = !mic;
    $("#btnSelfMic").textContent = "🎤 مايكي يعمل"; $("#btnSelfMic").classList.remove("off");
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
  document.querySelectorAll(".rx").forEach((b) => (b.onclick = () => { const e = b.dataset.e; showReact(e); broadcast({ t: "react", e }); }));
  $("#zIn").onclick = () => S.board && S.board.zoomBy(1.4);
  $("#zOut").onclick = () => S.board && S.board.zoomBy(1 / 1.4);
  $("#zReset").onclick = () => S.board && S.board.resetView();
  window.addEventListener("resize", () => S.board && S.board.resetView());

  /* ---------- ربط الأزرار ---------- */
  function toggleTrack(kind, btn, on, off) {
    if (!S.local) return;
    const tr = kind === "audio" ? S.local.getAudioTracks() : S.local.getVideoTracks();
    if (!tr.length) return toast("غير متاح");
    const v = !tr[0].enabled; tr.forEach((t) => (t.enabled = v));
    btn.textContent = v ? on : off; btn.classList.toggle("off", !v);
  }
  $("#btnTeacher").onclick = startTeacher;
    $("#btnMic").onclick = () => toggleTrack("audio", $("#btnMic"), "🎤 المايك يعمل", "🔇 المايك متوقف");
  $("#btnCam").onclick = () => toggleTrack("video", $("#btnCam"), "📷 الكاميرا تعمل", "🚫 الكاميرا متوقفة");
  $("#btnSelfMic").onclick = () => toggleTrack("audio", $("#btnSelfMic"), "🎤 مايكي يعمل", "🔇 مايكي متوقف");
  $("#btnFlip").onclick = flipCamera;
  $("#btnSave").onclick = saveImage;
  $("#btnHand").onclick = () => {
    S.hand = !S.hand; $("#btnHand").textContent = S.hand ? "✋ إنزال اليد" : "✋ رفع اليد";
    try { S.conn.send({ t: "hand", on: S.hand }); } catch (e) {}
  };
  $("#btnInvite").onclick = async () => {
    const url = location.origin + location.pathname + "?room=" + S.code;
    const text = "انضم إلى حصتي على إرتقِ. الرمز: " + S.code + "\n" + url;
    try { if (navigator.share) { await navigator.share({ title: "إرتقِ", text }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(text); toast("تم نسخ رابط الدعوة"); } catch (e) { prompt("انسخ الدعوة:", text); }
  };
  $("#codeChip").onclick = async () => { try { await navigator.clipboard.writeText(S.code); toast("تم نسخ الرمز"); } catch (e) { toast("الرمز: " + S.code); } };
  $("#btnEnd").onclick = () => {
    if (!confirm("إنهاء الحصة لجميع التلاميذ؟ تأكد من حفظ السبورة أولاً.")) return;
    broadcast({ t: "end" }); setTimeout(() => cleanup(), 400);
  };
  $("#btnLeave").onclick = () => { if (confirm("مغادرة الحصة؟")) { S.ended = true; cleanup(); } };
  $("#btnFull").onclick = () => { const s = $("#stage"); try { document.fullscreenElement ? document.exitFullscreen() : s.requestFullscreen(); } catch (e) {} };
  $("#pip").onclick = () => $("#pip").classList.toggle("big");
  $("#tapPlay").onclick = () => { document.querySelectorAll("#room video").forEach((v) => v.play().catch(() => {})); $("#tapPlay").hidden = true; };
  document.querySelectorAll(".tab").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
  $("#chatForm").onsubmit = (e) => {
    e.preventDefault();
    const inp = $("#chatInput"), text = inp.value.trim(); if (!text) return; inp.value = "";
    if (S.role === "teacher") { const m = { t: "chat", name: S.name, text }; broadcast(m); addChat(m); }
    else { try { S.conn.send({ t: "chat", text }); } catch (er) {} }
  };
  window.addEventListener("beforeunload", (e) => { if (S.role === "teacher" && !S.ended && S.students.size) { e.preventDefault(); e.returnValue = ""; } });

  /* واجهة للحسابات (accounts.js) */
  window.IRTAQY_APP = {
    teacher(code, name, quality, verify) { S.fixed = { code, verify }; $("#tName").value = name; $("#tQuality").value = quality; startTeacher(); },
    student(code, name, getTicket) { window.IRTAQY_APP.__acct = true; S.fixedStudent = true; S.getTicket = getTicket; $("#sName").value = name; $("#sCode").value = code; startStudent(); }
  };
  $("#btnStudent").onclick = () => { window.IRTAQY_APP.__acct = false; S.fixedStudent = false; S.getTicket = null; startStudent(); };

  /* ---------- البداية ---------- */
  const v = "v" + C.VERSION;
  $("#verTop").textContent = "الإصدار " + C.VERSION; $("#verFoot").textContent = v; $("#verRoom").textContent = v;
  const room = new URLSearchParams(location.search).get("room");
  if (room) { $("#sCode").value = room.toUpperCase().slice(0, 6); $("#cardStudent").scrollIntoView({ block: "center" }); $("#sName").focus(); }
  $("#sCode").addEventListener("input", (e) => (e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")));
})();
