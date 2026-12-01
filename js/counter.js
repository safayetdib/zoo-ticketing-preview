"use strict";
/* Ticket counter (cashier POS): sell for today, ID check for concessions, cash/MFS/card, receipt, shift totals, supervisor void. */
(() => {
  const {$, $$, L, num, tk, fmt, esc, toLatin, ymd, days, leftOf, PRICE} = NZ;
  const POINTS = ["C1", "C2", "C3", "C4", "C5", "P1", "P2", "P3", "P4", "P5"];
  const SUPERVISOR_PIN = "1234"; // demo only
  const TYPES = [
    {k: "adult", bn: "প্রাপ্তবয়স্ক", en: "Adult"},
    {k: "child", bn: "শিশু (৩–১২ বছর)", en: "Child (3–12)"},
    {k: "student", bn: "শিক্ষার্থী", en: "Student", doc: ["শিক্ষার্থী পরিচয়পত্র", "student ID"]},
    {k: "disabled", bn: "প্রতিবন্ধী ব্যক্তি", en: "Person with disability", doc: ["প্রতিবন্ধী পরিচয়পত্র", "disability ID card"]},
  ];
  const pointName = p => (p.startsWith("P") ? L("পপ-আপ ", "Pop-up ") : L("কাউন্টার ", "Counter ")) + p;
  let point = NZ.store.get("nz-counter", "C1");
  if (!POINTS.includes(point)) point = "C1";
  const blank = () => ({adult: 0, child: 0, student: 0, disabled: 0});
  let q = blank(), method = "cash", received = "", docOk = false, phase = "sell", last = null, err = "", voidFor = null, mfsTimer = null;
  const today = () => ymd(new Date());
  const persons = () => q.adult + q.child + q.student + q.disabled;
  const amount = () => NZ.orderTotal(q);
  const needsDoc = () => q.student > 0 || q.disabled > 0;

  /* ---------- point select ---------- */
  function renderPoints() {
    $("#point").innerHTML = POINTS.map(p => `<option value="${p}" ${p === point ? "selected" : ""}>${esc(pointName(p))}</option>`).join("");
  }
  $("#point").addEventListener("change", e => { point = e.target.value; NZ.store.set("nz-counter", point); renderSide(); });

  /* ---------- sell panel ---------- */
  function sellHtml() {
    const left = leftOf(days[0]);
    if (phase === "done" && last) return receiptHtml(last);
    if (phase === "mfs") return `<div class="wait-pay"><span class="demo-tag">${L("ডেমো · কোনো টাকা কাটা হবে না", "Demo · no money is taken")}</span>
      <h2>${L(`গ্রাহক QR স্ক্যান করে ${tk(amount())} পরিশোধ করবেন`, `Customer scans to pay ${tk(amount())}`)}</h2>
      <div class="qr">${NZ.qrSvg("DEMO-MFS|" + point + "|" + amount())}</div><div class="spinner"></div>
      <p class="hint">${L("বিকাশ, নগদ বা রকেট থেকে নিশ্চিতকরণের অপেক্ষা। নিশ্চিত হলেই টিকিট প্রিন্ট হবে।", "Waiting for bKash, Nagad or Rocket to confirm. The ticket prints once confirmed.")}</p>
      <button class="btn btn-line" type="button" data-act="cancel">${L("বাতিল", "Cancel")}</button></div>`;
    if (phase === "card") return `<div class="wait-pay"><span class="demo-tag">${L("ডেমো · কোনো টাকা কাটা হবে না", "Demo · no money is taken")}</span>
      <h2>${L(`${tk(amount())}-এর জন্য কার্ড ট্যাপ করুন বা ঢোকান`, `Tap or insert the card for ${tk(amount())}`)}</h2>
      <p class="hint">${L("ব্যাংকের টার্মিনাল অনুমোদন দিলে টিকিট প্রিন্ট হবে।", "The ticket prints once the bank terminal approves.")}</p>
      <button class="btn btn-green" type="button" data-act="cardok">${L("কার্ড অনুমোদিত", "Card approved")}</button>
      <button class="btn btn-line" type="button" data-act="cancel">${L("বাতিল", "Cancel")}</button></div>`;

    const typeHtml = TYPES.map(T => `<div class="type ${q[T.k] ? "on" : ""}">
        <div class="h"><b>${esc(L(T.bn, T.en))}</b><span>${tk(PRICE[T.k])}</span></div>
        <div class="row2"><span class="id">${T.doc ? L("পরিচয়পত্র যাচাই", "ID check") : ""}</span>
          <div class="stepper"><button type="button" data-q="${T.k}" data-d="-1" ${q[T.k] <= 0 ? "disabled" : ""} aria-label="${L("কমান", "Fewer")}">−</button><output>${num(q[T.k])}</output><button type="button" data-q="${T.k}" data-d="1" aria-label="${L("বাড়ান", "More")}">+</button></div></div></div>`).join("");
    const docs = TYPES.filter(T => T.doc && q[T.k]).map(T => L(T.doc[0], T.doc[1]));
    const amt = amount(), rec = Number(received) || 0;
    const quick = [amt, Math.ceil(amt / 100) * 100, Math.ceil(amt / 500) * 500, 1000].filter((v, i, a) => v > 0 && a.indexOf(v) === i).slice(0, 4);
    return `<h2 style="font-size:22px;margin-bottom:14px">${L("নতুন বিক্রি", "New sale")}</h2>
      ${left <= 0 ? `<div class="banner bad" style="margin-bottom:12px">${L("আজকের দৈনিক সীমা পূর্ণ। সব জায়গায় বিক্রি বন্ধ।", "Today's daily limit is reached. Sales are closed everywhere.")}</div>` : ""}
      <div class="types">${typeHtml}</div>
      ${needsDoc() ? `<label class="idcheck" style="margin-top:12px"><input type="checkbox" id="docOk" ${docOk ? "checked" : ""}>${esc(L(docs.join(" ও ") + " দেখে যাচাই করেছি", "I have checked the " + docs.join(" and ")))}</label>` : ""}
      <div class="field" style="margin-top:16px"><label>${L("পেমেন্ট", "Payment")}</label><div class="chips">
        ${["cash", "mfs", "card"].map(m => `<button type="button" class="chip" data-m="${m}" aria-pressed="${method === m}">${esc(NZ.methodName(m))}</button>`).join("")}</div></div>
      ${method === "cash" && amt > 0 ? `<div class="cashrow" style="margin-top:14px">
        <div class="field"><label for="recv">${L("প্রাপ্ত টাকা", "Cash received")}</label><input class="input" id="recv" inputmode="numeric" value="${esc(received)}" placeholder="${amt}">
          <div class="quick-cash">${quick.map(v => `<button type="button" data-cash="${v}">${tk(v)}</button>`).join("")}</div></div>
        <div class="field"><label>${L("ফেরত দিন", "Change")}</label><div class="change" id="change">${rec >= amt ? tk(rec - amt) : "–"}</div></div></div>` : ""}
      ${err ? `<p class="err" style="margin-top:10px">${esc(err)}</p>` : ""}
      <div class="sale-total" style="margin-top:16px"><div><span class="hint">${L(`${num(persons())} জন দর্শনার্থী · প্রাণী জাদুঘর অন্তর্ভুক্ত`, `${persons()} visitors · museum included`)}</span><strong style="display:block">${tk(amt)}</strong></div>
        <button class="btn btn-red" type="button" data-act="issue" ${persons() === 0 || left <= 0 ? "disabled" : ""}>${method === "cash" ? L("টাকা নিয়ে প্রিন্ট করুন", "Take cash and print") : method === "mfs" ? L("MFS QR দেখান", "Show MFS QR") : L("কার্ডে চার্জ করুন", "Charge the card")}</button></div>`;
  }

  function receiptHtml(t) {
    const lines = TYPES.filter(T => t[T.k]).map(T => `<div class="rr"><span>${num(t[T.k])} × ${esc(L(T.bn, T.en))}</span><span>${num(t[T.k] * PRICE[T.k])}</span></div>`).join("");
    const change = t.cashReceived ? t.cashReceived - t.amount : 0;
    return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px"><h2 style="font-size:22px">${L("টিকিট প্রিন্ট হয়েছে", "Ticket printed")}</h2><span class="tag-sm tag-ok">${L("পরিশোধিত", "Paid")} · ${esc(NZ.methodName(t.method))}</span></div>
      <div class="receipt"><b>${L("জাতীয় চিড়িয়াখানা", "BANGLADESH NATIONAL ZOO")}</b><span>${L("মিরপুর, ঢাকা", "Mirpur, Dhaka")} · ${esc(pointName(t.point))}</span><hr>
        <div class="qr">${NZ.qrSvg(NZ.payload(t))}</div><span class="mono">${esc(t.id)}</span>
        <span>${esc(fmt(new Date(t.createdAt), {day: "numeric", month: "long", year: "numeric"}))} · ${L(`${num(t.persons)} জন`, `${t.persons} visitors`)}</span><hr>${lines}<hr>
        <div class="rr"><b>${L("মোট টাকা", "TOTAL Tk")}</b><b>${num(t.amount)}</b></div>
        ${t.cashReceived ? `<div class="rr"><span>${L("প্রাপ্ত", "Received")} ${num(t.cashReceived)}</span><span>${L("ফেরত", "Change")} ${num(change)}</span></div>` : ""}
        <span>${L("প্রাণী জাদুঘর অন্তর্ভুক্ত · প্রত্যেকে একবার প্রবেশ", "Museum included · one entry each")}</span></div>
      <button class="btn btn-red" type="button" data-act="new" style="width:100%;margin-top:16px">${L("নতুন বিক্রি", "New sale")}</button>`;
  }

  function renderSell() { $("#sell").innerHTML = sellHtml(); }

  function issue() {
    clearTimeout(mfsTimer);
    if (persons() > leftOf(days[0])) { err = L(`আজ মাত্র ${num(leftOf(days[0]))}টি টিকিট বাকি।`, `Only ${leftOf(days[0])} tickets are left today.`); phase = "sell"; renderSell(); return; }
    last = NZ.issueTicket({date: today(), ...q, method, channel: "counter", point,
      cashReceived: method === "cash" ? (Number(received) || amount()) : 0, docChecked: needsDoc()});
    phase = "done"; err = "";
    render();
  }

  $("#sell").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    err = "";
    if (b.dataset.q) { q[b.dataset.q] = Math.max(0, Math.min(20, q[b.dataset.q] + Number(b.dataset.d))); }
    else if (b.dataset.m) { method = b.dataset.m; }
    else if (b.dataset.cash) { received = b.dataset.cash; }
    else if (b.dataset.act === "issue") {
      if (needsDoc() && !docOk) err = L("বিক্রির আগে ছাড়ের পরিচয়পত্র যাচাই করুন।", "Check the concession ID before selling.");
      else if (method === "cash") { if ((Number(received) || amount()) < amount()) err = L("প্রাপ্ত টাকা মোট মূল্যের চেয়ে কম।", "Cash received is less than the total."); else return issue(); }
      else if (method === "mfs") { phase = "mfs"; renderSell(); mfsTimer = setTimeout(() => { if (phase === "mfs") issue(); }, 2500); return; }
      else phase = "card";
    }
    else if (b.dataset.act === "cardok") return issue();
    else if (b.dataset.act === "cancel") { clearTimeout(mfsTimer); phase = "sell"; }
    else if (b.dataset.act === "new") { q = blank(); method = "cash"; received = ""; docOk = false; phase = "sell"; last = null; }
    renderSell();
  });
  $("#sell").addEventListener("change", e => { if (e.target.id === "docOk") docOk = e.target.checked; });
  $("#sell").addEventListener("input", e => {
    if (e.target.id !== "recv") return;
    received = toLatin(e.target.value).replace(/\D/g, "").slice(0, 6);
    e.target.value = received;
    const r = Number(received), a = amount();
    $("#change").textContent = r >= a ? tk(r - a) : "–";
  });

  /* ---------- shift summary and recent sales ---------- */
  function renderSide() {
    const mine = NZ.tickets.all().filter(t => t.point === point && t.createdAt && ymd(new Date(t.createdAt)) === today());
    const valid = mine.filter(t => t.status !== "void");
    const sum = f => valid.filter(f).reduce((a, t) => a + t.amount, 0);
    const cash = sum(t => t.method === "cash"), card = sum(t => t.method === "card"), mfs = sum(t => !["cash", "card"].includes(t.method));
    $("#shift").innerHTML = `<div style="display:flex;justify-content:space-between;gap:10px;align-items:baseline"><h3 style="margin:0">${L("শিফটের হিসাব", "Shift summary")}</h3><span class="hint">${esc(pointName(point))} · ${L("আজ", "today")}</span></div>
      <dl class="kv" style="margin-top:14px">
        <dt>${L("বিক্রি", "Sales")}</dt><dd>${num(valid.length)}</dd>
        <dt>${L("দর্শনার্থী", "Visitors")}</dt><dd>${num(valid.reduce((a, t) => a + t.persons, 0))}</dd>
        <dt>${L("নগদ", "Cash")}</dt><dd>${tk(cash)}</dd><dt>MFS</dt><dd>${tk(mfs)}</dd><dt>${L("কার্ড", "Card")}</dt><dd>${tk(card)}</dd>
        <dt style="color:var(--ink);font-weight:700">${L("ড্রয়ারে থাকার কথা", "Cash in the drawer")}</dt><dd style="color:var(--green-700)">${tk(cash)}</dd>
        <dt>${L("বাতিল", "Voided")}</dt><dd>${num(mine.length - valid.length)}</dd></dl>
      <p class="hint" style="margin-top:12px">${L("শিফট শেষে ড্রয়ারের টাকা গুনে মিলিয়ে নিন। পার্থক্য থাকলে সুপারভাইজার অনুমোদন করবেন।", "At the end of the shift, count the drawer and match it. A supervisor signs off any difference.")}</p>`;
    const rows = mine.slice(0, 10).map(t => {
      const used = (t.entries || []).length > 0;
      const st = t.status === "void" ? `<span class="tag-sm tag-bad">${L("বাতিল", "Void")}</span>` : used ? `<span class="tag-sm tag-mut">${L("প্রবেশ করেছে", "Entered")}</span>` : `<span class="tag-sm tag-ok">${L("বৈধ", "Valid")}</span>`;
      const act = t.status !== "void" && !used ? (voidFor === t.id
        ? `<span class="pin"><input class="input" id="pin" inputmode="numeric" maxlength="4" placeholder="${L("পিন", "PIN")}" aria-label="${L("সুপারভাইজার পিন", "Supervisor PIN")}"><button class="btn btn-red btn-sm" type="button" data-void="${esc(t.id)}">${L("বাতিল করুন", "Void")}</button></span>`
        : `<button class="btn btn-line btn-sm" type="button" data-ask="${esc(t.id)}">${L("বাতিল…", "Void…")}</button>`) : "";
      return `<tr><td>${esc(fmt(new Date(t.createdAt), {hour: "2-digit", minute: "2-digit", hour12: false}))}</td><td class="mono">${esc(t.id.slice(-5))}</td><td class="r">${num(t.persons)}</td><td class="r">${tk(t.amount)}</td><td>${st}</td><td class="r">${act}</td></tr>`;
    }).join("");
    $("#recent").innerHTML = `<h3>${L("সাম্প্রতিক বিক্রি", "Recent sales")}</h3>` + (rows
      ? `<div class="scroll-x"><table class="data"><thead><tr><th>${L("সময়", "Time")}</th><th>${L("টিকিট", "Ticket")}</th><th class="r">${L("জন", "Pax")}</th><th class="r">${L("টাকা", "Amount")}</th><th>${L("অবস্থা", "Status")}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
         <p class="hint" style="margin-top:10px">${L("বাতিলের জন্য সুপারভাইজারের পিন লাগে (ডেমো পিন: ১২৩৪)। গেটে ব্যবহৃত টিকিট বাতিল করা যায় না।", "Voids need a supervisor PIN (demo PIN: 1234). A ticket used at the gate cannot be voided.")}</p>`
      : `<p class="hint">${L("এই কাউন্টারে আজ এখনো কোনো বিক্রি হয়নি।", "No sales at this counter yet today.")}</p>`);
  }
  $("#recent").addEventListener("click", e => {
    const ask = e.target.closest("[data-ask]"), go = e.target.closest("[data-void]");
    if (ask) { voidFor = ask.dataset.ask; renderSide(); const i = $("#pin"); if (i) i.focus(); return; }
    if (go) {
      const pin = toLatin(($("#pin") || {}).value || "");
      if (pin !== SUPERVISOR_PIN) { $("#pin").setAttribute("aria-invalid", "true"); $("#pin").value = ""; $("#pin").placeholder = L("ভুল পিন", "Wrong PIN"); return; }
      NZ.tickets.update(go.dataset.void, {status: "void", voidedAt: new Date().toISOString(), voidedBy: point});
      voidFor = null; render();
    }
  });

  function render() {
    renderPoints();
    $("#leftToday").textContent = L(`আজ ${num(leftOf(days[0]))}টি টিকিট বাকি · দৈনিক সীমা ${num(NZ.DAILY_LIMIT)}`, `${num(leftOf(days[0]))} tickets left today · daily limit ${num(NZ.DAILY_LIMIT)}`);
    renderSell(); renderSide();
  }
  NZ.onStore(() => { if (!document.activeElement || document.activeElement.id !== "pin") render(); });
  NZ.onLang(render);
  NZ.start();
})();
