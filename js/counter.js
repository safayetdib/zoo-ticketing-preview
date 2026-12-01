"use strict";
/* Ticket counter POS: ticket tiles -> order -> tender (cash keypad / MFS QR / card terminal) -> receipt.
   Recent sales with supervisor void, and an end-of-shift (X) report. */
(() => {
  const {$, $$, L, num, tk, fmt, esc, toLatin, ymd, days, leftOf, PRICE} = NZ;
  const POINTS = ["C1", "C2", "C3", "C4", "C5", "P1", "P2", "P3", "P4", "P5"];
  const SUPERVISOR_PIN = "1234"; // demo only
  const OPENING_FLOAT = 2000;    // demo: change kept in the drawer at the start of a shift
  const NOTES = [100, 200, 500, 1000];
  const TYPES = [
    {k: "adult", bn: "প্রাপ্তবয়স্ক", en: "Adult", sub: ["১২ বছরের বেশি", "Over 12"]},
    {k: "child", bn: "শিশু", en: "Child", sub: ["৩ থেকে ১২ বছর", "3 to 12 years"]},
    {k: "student", bn: "শিক্ষার্থী", en: "Student", sub: ["পরিচয়পত্র লাগবে", "ID required"], doc: ["শিক্ষার্থী পরিচয়পত্র", "student ID"]},
    {k: "disabled", bn: "প্রতিবন্ধী ব্যক্তি", en: "Person with disability", sub: ["পরিচয়পত্র লাগবে", "ID required"], doc: ["প্রতিবন্ধী পরিচয়পত্র", "disability ID card"]},
  ];
  const ICON = {
    cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/></svg>',
    mfs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 6h4M11 18h2"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
  };
  const pointName = p => (p.startsWith("P") ? L("পপ-আপ ", "Pop-up ") : L("কাউন্টার ", "Counter ")) + p;
  const today = () => ymd(new Date());
  const time = iso => fmt(new Date(iso), {hour: "2-digit", minute: "2-digit", hour12: false});

  let point = NZ.store.get("nz-counter", "C1");
  if (!POINTS.includes(point)) point = "C1";
  const blank = () => ({adult: 0, child: 0, student: 0, disabled: 0});
  let q = blank(), method = "cash", tendered = "", docOk = false, waiting = null, waitTimer = null, err = "", voidFor = null, tab = "recent", lastSale = null;
  const persons = () => q.adult + q.child + q.student + q.disabled;
  const total = () => NZ.orderTotal(q);
  const needsDoc = () => q.student > 0 || q.disabled > 0;
  const paid = () => Number(tendered) || 0;

  /* ---------- shift ---------- */
  const shiftKey = () => `nz-shift-${point}-${today()}`;
  function shiftStart() {
    let s = NZ.store.get(shiftKey(), "");
    if (!s) { s = new Date().toISOString(); NZ.store.set(shiftKey(), s); }
    return s;
  }
  const mySales = () => NZ.tickets.all().filter(t => t.point === point && t.createdAt && ymd(new Date(t.createdAt)) === today());

  /* ---------- top bar ---------- */
  function renderBar() {
    $("#point").innerHTML = POINTS.map(p => `<option value="${p}" ${p === point ? "selected" : ""}>${esc(pointName(p))}</option>`).join("");
    $("#shiftStart").textContent = time(shiftStart());
    $("#leftToday").textContent = num(leftOf(days[0]));
  }

  /* ---------- tiles ---------- */
  function renderTiles() {
    $("#tiles").innerHTML = TYPES.map(T => `<button type="button" class="tile-btn ${q[T.k] ? "on" : ""} ${PRICE[T.k] === 0 ? "free" : ""}" data-add="${T.k}" aria-label="${esc(L(T.bn, T.en))}, ${tk(PRICE[T.k])}, ${L("যোগ করুন", "add one")}">
        ${q[T.k] ? `<span class="badge">${num(q[T.k])}</span>` : ""}
        <b>${esc(L(T.bn, T.en))}</b><span class="${T.doc ? "need" : "sub"}">${esc(L(T.sub[0], T.sub[1]))}</span>
        <span class="pr">${PRICE[T.k] === 0 ? L("বিনামূল্যে", "Free") : tk(PRICE[T.k])}</span></button>`).join("");
    const docs = TYPES.filter(T => T.doc && q[T.k]).map(T => L(T.doc[0], T.doc[1]));
    $("#idcheck").innerHTML = needsDoc()
      ? `<label class="idcheck" style="margin-top:14px"><input type="checkbox" id="docOk" ${docOk ? "checked" : ""}>${esc(L(docs.join(" ও ") + " দেখে যাচাই করেছি", "I have checked the " + docs.join(" and ")))}</label>` : "";
  }

  /* ---------- cart and tender ---------- */
  function cartHtml() {
    if (waiting) return waitingHtml();
    const left = leftOf(days[0]);
    const lines = TYPES.filter(T => q[T.k]).map(T => `<li><div class="nm"><b>${esc(L(T.bn, T.en))}</b><span>${num(q[T.k])} × ${PRICE[T.k] ? tk(PRICE[T.k]) : L("বিনামূল্যে", "free")}</span></div>
        <div class="qty-mini"><button type="button" data-dec="${T.k}" aria-label="${L("কমান", "Fewer")}">−</button><output>${num(q[T.k])}</output><button type="button" data-add="${T.k}" aria-label="${L("বাড়ান", "More")}">+</button></div>
        <span class="amt">${tk(q[T.k] * PRICE[T.k])}</span></li>`).join("");
    const amt = total(), p = paid(), diff = p - amt;
    let tenderHtml = "";
    if (method === "cash") {
      tenderHtml = `<div class="tender"><div class="box"><span>${L("প্রাপ্ত টাকা", "Cash received")}</span><b>${tk(p)}</b></div>
          <div class="box ${amt === 0 ? "" : diff >= 0 ? "change" : "short"}"><span>${amt === 0 || diff >= 0 ? L("ফেরত দিন", "Change due") : L("আরও লাগবে", "Still due")}</span><b>${tk(Math.abs(diff >= 0 ? diff : diff))}</b></div></div>
        <div class="notes"><button type="button" class="exact" data-exact="1">${L("সঠিক টাকা", "Exact")}</button>${NOTES.map(n => `<button type="button" data-note="${n}">+${tk(n)}</button>`).join("")}</div>
        <div class="keypad" role="group" aria-label="${L("প্রাপ্ত টাকার কীপ্যাড", "Cash keypad")}">${["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"].map(k => `<button type="button" data-key="${k}" aria-label="${k === "⌫" ? L("শেষ অঙ্ক মুছুন", "Delete last digit") : k}">${k === "⌫" ? "⌫" : num(Number(k)).padStart(k.length, NZ.lang === "bn" ? "০" : "0")}</button>`).join("")}</div>`;
    } else if (method === "mfs") {
      tenderHtml = `<p class="hint">${L("গ্রাহক বিকাশ, নগদ বা রকেট অ্যাপ দিয়ে স্ক্রিনের QR স্ক্যান করবেন। নিশ্চিত হলে টিকিট নিজে থেকেই প্রিন্ট হবে।", "The customer scans the QR on screen with bKash, Nagad or Rocket. The ticket prints once payment is confirmed.")}</p>`;
    } else {
      tenderHtml = `<p class="hint">${L("পরিমাণ কার্ড টার্মিনালে পাঠানো হবে। গ্রাহক কার্ড ট্যাপ বা প্রবেশ করাবেন।", "The amount is sent to the card terminal. The customer taps or inserts the card.")}</p>`;
    }
    const ready = persons() > 0 && left > 0 && (method !== "cash" || p >= amt);
    const label = method === "cash" ? L(`বিক্রি সম্পন্ন · ${tk(amt)}`, `Complete sale · ${tk(amt)}`) : method === "mfs" ? L(`MFS QR দেখান · ${tk(amt)}`, `Show MFS QR · ${tk(amt)}`) : L(`কার্ড টার্মিনালে পাঠান · ${tk(amt)}`, `Send to card terminal · ${tk(amt)}`);
    return `<div class="sec-head"><h2>${L("বর্তমান বিক্রি", "Current sale")}</h2>${persons() ? `<button type="button" class="linkish" data-clear="1">${L("সব মুছুন", "Clear")}</button>` : ""}</div>
      ${left <= 0 ? `<div class="banner bad">${L("আজকের দৈনিক সীমা পূর্ণ। বিক্রি বন্ধ।", "Today's daily limit is reached. Sales are closed.")}</div>` : ""}
      ${lines ? `<ul class="cart-lines">${lines}</ul>` : `<div class="cart-empty">${L("বাঁ পাশ থেকে টিকিট যোগ করুন", "Add tickets from the left")}</div>`}
      <div class="cart-total"><span>${L(`মোট · ${num(persons())} জন`, `Total · ${persons()} visitors`)}</span><strong>${tk(amt)}</strong></div>
      <div class="seg" role="group" aria-label="${L("পেমেন্ট পদ্ধতি", "Payment method")}">${["cash", "mfs", "card"].map(m => `<button type="button" data-m="${m}" aria-pressed="${method === m}">${ICON[m]}${esc(m === "cash" ? L("নগদ টাকা", "Cash") : m === "mfs" ? "MFS" : L("কার্ড", "Card"))}</button>`).join("")}</div>
      ${tenderHtml}
      ${err ? `<p class="err">${esc(err)}</p>` : ""}
      <button type="button" class="btn btn-red complete" data-complete="1" ${ready ? "" : "disabled"}>${label}</button>`;
  }
  function waitingHtml() {
    const amt = total();
    const demo = `<span class="demo-tag">${L("ডেমো · কোনো টাকা কাটা হবে না", "Demo · no money is taken")}</span>`;
    if (waiting === "mfs") return `<div class="waiting">${demo}<h2>${L(`গ্রাহক QR স্ক্যান করে ${tk(amt)} পরিশোধ করবেন`, `Customer scans to pay ${tk(amt)}`)}</h2>
      <div class="qr">${NZ.qrSvg("DEMO-MFS|" + point + "|" + amt)}</div><div class="spinner"></div>
      <p class="hint">${L("প্রদানকারীর নিশ্চিতকরণের অপেক্ষা…", "Waiting for the provider to confirm…")}</p>
      <button type="button" class="btn btn-line" data-cancel="1">${L("বাতিল", "Cancel")}</button></div>`;
    return `<div class="waiting">${demo}<h2>${L(`কার্ড টার্মিনালে ${tk(amt)}`, `${tk(amt)} on the card terminal`)}</h2><div class="spinner"></div>
      <p class="hint">${L("গ্রাহক কার্ড ট্যাপ বা প্রবেশ করাচ্ছেন…", "The customer is tapping or inserting the card…")}</p>
      <button type="button" class="btn btn-green" data-approve="1">${L("কার্ড অনুমোদিত", "Card approved")}</button>
      <button type="button" class="btn btn-line" data-cancel="1">${L("বাতিল", "Cancel")}</button></div>`;
  }
  const renderCart = () => { $("#cart").innerHTML = cartHtml(); };

  /* ---------- complete a sale ---------- */
  function complete() {
    clearTimeout(waitTimer); waiting = null;
    if (persons() > leftOf(days[0])) { err = L(`আজ মাত্র ${num(leftOf(days[0]))}টি টিকিট বাকি।`, `Only ${leftOf(days[0])} tickets are left today.`); renderCart(); return; }
    lastSale = NZ.issueTicket({date: today(), ...q, method, channel: "counter", point,
      cashReceived: method === "cash" ? paid() : 0, docChecked: needsDoc()});
    q = blank(); tendered = ""; docOk = false; err = ""; method = "cash";
    render();
    openReceipt(lastSale);
  }
  function tryComplete() {
    if (waiting || persons() === 0) return;
    if (needsDoc() && !docOk) { err = L("বিক্রির আগে ছাড়ের পরিচয়পত্র যাচাই করুন।", "Check the concession ID before selling."); renderCart(); return; }
    if (method === "cash") { if (paid() < total()) { err = L("প্রাপ্ত টাকা মোট মূল্যের চেয়ে কম।", "Cash received is less than the total."); renderCart(); return; } complete(); return; }
    waiting = method; err = "";
    renderCart();
    if (method === "mfs") waitTimer = setTimeout(() => { if (waiting === "mfs") complete(); }, 2600);
  }

  /* ---------- receipt ---------- */
  function receiptHtml(t) {
    const lines = TYPES.filter(T => t[T.k]).map(T => `<div class="rr"><span>${num(t[T.k])} × ${esc(L(T.bn, T.en))}</span><span>${num(t[T.k] * PRICE[T.k])}</span></div>`).join("");
    return `<div class="receipt"><b>${L("জাতীয় চিড়িয়াখানা", "BANGLADESH NATIONAL ZOO")}</b><span>${L("মিরপুর, ঢাকা", "Mirpur, Dhaka")} · ${esc(pointName(t.point))}</span><hr>
      <div class="qr">${NZ.qrSvg(NZ.payload(t))}</div><span class="mono">${esc(t.id)}</span>
      <span>${esc(fmt(new Date(t.createdAt), {day: "numeric", month: "long", year: "numeric"}))} · ${esc(time(t.createdAt))}</span><hr>${lines}<hr>
      <div class="rr"><b>${L("মোট টাকা", "TOTAL Tk")}</b><b>${num(t.amount)}</b></div>
      <div class="rr"><span>${L("পরিশোধ", "Paid by")}</span><span>${esc(NZ.methodName(t.method))}</span></div>
      ${t.method === "cash" ? `<div class="rr"><span>${L("প্রাপ্ত", "Received")}</span><span>${num(t.cashReceived)}</span></div><div class="rr"><b>${L("ফেরত", "Change")}</b><b>${num(t.cashReceived - t.amount)}</b></div>` : ""}
      <hr><span>${L(`${num(t.persons)} জন প্রবেশ · প্রাণী জাদুঘর অন্তর্ভুক্ত`, `Admits ${t.persons} · museum included`)}</span><span>${L("লেনদেন", "Txn")} ${esc(NZ.txnId(t))}</span></div>`;
  }
  function openReceipt(t) {
    const change = t.method === "cash" ? t.cashReceived - t.amount : 0;
    $("#rcTitle").textContent = L("বিক্রি সম্পন্ন", "Sale complete");
    $("#rcBody").innerHTML = (t.method === "cash" && change > 0 ? `<div class="banner ok" style="text-align:center;font-size:18px">${L(`গ্রাহককে ফেরত দিন: <b>${tk(change)}</b>`, `Give change: <b>${tk(change)}</b>`)}</div>` : "")
      + receiptHtml(t)
      + `<div class="rc-actions"><button type="button" class="btn btn-line" id="rcPrint">${L("রসিদ প্রিন্ট", "Print receipt")}</button><button type="button" class="btn btn-red" id="rcNew">${L("নতুন বিক্রি", "New sale")} <kbd style="margin-left:6px">Enter</kbd></button></div>`;
    $("#receiptModal").hidden = false;
    $("#rcNew").focus();
  }
  const closeReceipt = () => { $("#receiptModal").hidden = true; };

  /* ---------- recent sales and shift report ---------- */
  function recentHtml() {
    const mine = mySales();
    if (!mine.length) return `<p class="hint">${L("এই কাউন্টারে আজ এখনো কোনো বিক্রি হয়নি।", "No sales at this counter yet today.")}</p>`;
    const rows = mine.slice(0, 15).map(t => {
      const used = (t.entries || []).length > 0;
      const st = t.status === "void" ? `<span class="tag-sm tag-bad">${L("বাতিল", "Void")}</span>` : used ? `<span class="tag-sm tag-mut">${L("প্রবেশ করেছে", "Entered")}</span>` : `<span class="tag-sm tag-ok">${L("বৈধ", "Valid")}</span>`;
      const act = t.status !== "void" && !used ? (voidFor === t.id
        ? `<span class="pin"><input class="input" id="pin" inputmode="numeric" maxlength="4" placeholder="${L("পিন", "PIN")}" aria-label="${L("সুপারভাইজার পিন", "Supervisor PIN")}"><button class="btn btn-red btn-sm" type="button" data-void="${esc(t.id)}">${L("বাতিল করুন", "Void")}</button></span>`
        : `<button class="btn btn-line btn-sm" type="button" data-ask="${esc(t.id)}">${L("বাতিল…", "Void…")}</button>`) : "";
      return `<tr><td>${esc(time(t.createdAt))}</td><td class="mono">${esc(t.id)}</td><td class="r">${num(t.persons)}</td><td class="r">${tk(t.amount)}</td><td>${esc(NZ.methodName(t.method))}</td><td>${st}</td><td class="r"><button class="btn btn-line btn-sm" type="button" data-show="${esc(t.id)}">${L("রসিদ", "Receipt")}</button> ${act}</td></tr>`;
    }).join("");
    return `<div class="scroll-x"><table class="data"><thead><tr><th>${L("সময়", "Time")}</th><th>${L("টিকিট", "Ticket")}</th><th class="r">${L("জন", "Pax")}</th><th class="r">${L("টাকা", "Amount")}</th><th>${L("পদ্ধতি", "Method")}</th><th>${L("অবস্থা", "Status")}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="hint" style="margin-top:10px">${L("বাতিলের জন্য সুপারভাইজারের পিন লাগে (ডেমো পিন: ১২৩৪)। গেটে ব্যবহৃত টিকিট বাতিল করা যায় না।", "Voids need a supervisor PIN (demo PIN: 1234). A ticket used at the gate cannot be voided.")}</p>`;
  }
  function shiftHtml() {
    const mine = mySales(), valid = mine.filter(t => t.status !== "void"), voids = mine.filter(t => t.status === "void");
    const sum = f => valid.filter(f).reduce((a, t) => a + t.amount, 0);
    const cash = sum(t => t.method === "cash"), card = sum(t => t.method === "card"), mfs = sum(t => !["cash", "card"].includes(t.method));
    const count = k => valid.reduce((a, t) => a + (t[k] || 0), 0);
    return `<div class="report">
      <div><h3>${L("বিক্রি", "Sales")}</h3><dl class="kv"><dt>${L("লেনদেন", "Transactions")}</dt><dd>${num(valid.length)}</dd><dt>${L("দর্শনার্থী", "Visitors")}</dt><dd>${num(valid.reduce((a, t) => a + t.persons, 0))}</dd>
        ${TYPES.map(T => `<dt>${esc(L(T.bn, T.en))}</dt><dd>${num(count(T.k))}</dd>`).join("")}<dt>${L("বাতিল", "Voided")}</dt><dd>${num(voids.length)} · ${tk(voids.reduce((a, t) => a + t.amount, 0))}</dd></dl></div>
      <div><h3>${L("পেমেন্ট", "Payments")}</h3><dl class="kv"><dt>${L("নগদ", "Cash")}</dt><dd>${tk(cash)}</dd><dt>MFS</dt><dd>${tk(mfs)}</dd><dt>${L("কার্ড", "Card")}</dt><dd>${tk(card)}</dd><dt style="color:var(--ink);font-weight:700">${L("মোট", "Total")}</dt><dd>${tk(cash + mfs + card)}</dd></dl></div>
      <div><h3>${L("ক্যাশ ড্রয়ার", "Cash drawer")}</h3><dl class="kv"><dt>${L("শুরুর খুচরা টাকা", "Opening float")}</dt><dd>${tk(OPENING_FLOAT)}</dd><dt>${L("নগদ বিক্রি", "Cash sales")}</dt><dd>${tk(cash)}</dd><dt style="color:var(--ink);font-weight:700">${L("ড্রয়ারে থাকার কথা", "Expected in drawer")}</dt><dd style="color:var(--green-700)">${tk(OPENING_FLOAT + cash)}</dd><dt>${L("ট্রেজারিতে জমা", "To deposit")}</dt><dd>${tk(cash)}</dd></dl></div>
    </div>
    <p class="hint" style="margin-top:14px">${L(`শিফট শুরু ${time(shiftStart())}। শিফট শেষে ড্রয়ারের টাকা গুনে মিলিয়ে নিন। পার্থক্য থাকলে সুপারভাইজার অনুমোদন করবেন।`, `Shift started ${time(shiftStart())}. At the end of the shift, count the drawer against this report. A supervisor signs off any difference.`)}</p>`;
  }
  function renderTabs() {
    $$(".tabs [role=tab]").forEach(b => { const on = b.id === "tab-" + tab; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    $("#pane-recent").hidden = tab !== "recent"; $("#pane-shift").hidden = tab !== "shift";
    if (tab === "recent") $("#pane-recent").innerHTML = recentHtml(); else $("#pane-shift").innerHTML = shiftHtml();
  }

  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 2600); }
  function render() { renderBar(); renderTiles(); renderCart(); renderTabs(); }

  /* ---------- events ---------- */
  const add = k => { q[k] = Math.min(20, q[k] + 1); err = ""; renderTiles(); renderCart(); };
  $("#tiles").addEventListener("click", e => { const b = e.target.closest("[data-add]"); if (b && !waiting) add(b.dataset.add); });
  $("#idcheck").addEventListener("change", e => { if (e.target.id === "docOk") { docOk = e.target.checked; err = ""; renderCart(); } });
  $("#cart").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.add) return add(d.add);
    if (d.dec) { q[d.dec] = Math.max(0, q[d.dec] - 1); err = ""; renderTiles(); }
    else if (d.clear) { q = blank(); tendered = ""; docOk = false; err = ""; renderTiles(); }
    else if (d.m) { method = d.m; err = ""; }
    else if (d.exact) tendered = String(total());
    else if (d.note) tendered = String(paid() + Number(d.note));
    else if (d.key) tendered = d.key === "⌫" ? tendered.slice(0, -1) : (tendered + d.key).replace(/^0+(?=\d)/, "").slice(0, 6);
    else if (d.complete) return tryComplete();
    else if (d.approve) return complete();
    else if (d.cancel) { clearTimeout(waitTimer); waiting = null; }
    renderCart();
  });
  document.addEventListener("keydown", e => {
    const el = e.target;
    if (el && el.matches && el.matches("input, select, textarea")) return;
    if (!$("#receiptModal").hidden) { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); closeReceipt(); } return; }
    if (e.key === "Enter") { e.preventDefault(); tryComplete(); }
    else if (e.key === "Escape") { clearTimeout(waitTimer); waiting = null; q = blank(); tendered = ""; docOk = false; err = ""; renderTiles(); renderCart(); }
    else if (method === "cash" && !waiting && /^[0-9০-৯]$/.test(e.key)) { tendered = (tendered + toLatin(e.key)).replace(/^0+(?=\d)/, "").slice(0, 6); renderCart(); }
    else if (method === "cash" && !waiting && e.key === "Backspace") { tendered = tendered.slice(0, -1); renderCart(); }
  });
  $("#point").addEventListener("change", e => { point = e.target.value; NZ.store.set("nz-counter", point); render(); });
  $("#reprintBtn").addEventListener("click", () => {
    const t = lastSale || mySales().find(x => x.status !== "void");
    if (t) openReceipt(t); else toast(L("এই কাউন্টারে আজ এখনো কোনো রসিদ নেই।", "No receipt at this counter yet today."));
  });
  $("#drawerBtn").addEventListener("click", () => toast(L("ড্রয়ার খোলা হয়েছে (বিক্রি ছাড়া)। ঘটনাটি লগে রাখা হয়েছে।", "Drawer opened (no sale). This has been logged.")));
  $("#rcClose").addEventListener("click", closeReceipt);
  $("#receiptModal").addEventListener("click", e => {
    if (e.target.id === "rcNew") closeReceipt();
    else if (e.target.id === "rcPrint") window.print();
    else if (e.target.id === "receiptModal") closeReceipt();
  });
  $(".tabs").addEventListener("click", e => { const b = e.target.closest("[role=tab]"); if (b) { tab = b.id.slice(4); renderTabs(); } });
  $("#pane-recent").addEventListener("click", e => {
    const ask = e.target.closest("[data-ask]"), go = e.target.closest("[data-void]"), show = e.target.closest("[data-show]");
    if (show) { const t = NZ.tickets.find(show.dataset.show); if (t) openReceipt(t); return; }
    if (ask) { voidFor = ask.dataset.ask; renderTabs(); const i = $("#pin"); if (i) i.focus(); return; }
    if (go) {
      const pin = $("#pin");
      if (toLatin(pin.value) !== SUPERVISOR_PIN) { pin.value = ""; pin.placeholder = L("ভুল পিন", "Wrong PIN"); pin.setAttribute("aria-invalid", "true"); pin.focus(); return; }
      NZ.tickets.update(go.dataset.void, {status: "void", voidedAt: new Date().toISOString(), voidedBy: point});
      voidFor = null; toast(L("টিকিট বাতিল হয়েছে। গ্রাহককে টাকা ফেরত দিন।", "Ticket voided. Refund the customer."));
      render();
    }
  });
  $("#pane-recent").addEventListener("keydown", e => { if (e.target.id === "pin" && e.key === "Enter") { const b = $("[data-void]"); if (b) b.click(); } });

  NZ.onStore(() => { renderBar(); if (!(document.activeElement && document.activeElement.id === "pin")) renderTabs(); });
  NZ.onLang(render);
  NZ.start();
})();
