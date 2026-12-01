"use strict";
/* Self-service kiosk: three big steps (choose, pay, take ticket), today only, resets itself for the next visitor. */
(() => {
  const {$, L, num, tk, esc, ymd, days, leftOf, PRICE} = NZ;
  const RESET_S = 20, IDLE_S = 90;
  let step = "choose", q = {adult: 1, child: 0}, method = null, ticket = null, resetAt = 0, timer = null, idleTimer = null;
  const persons = () => q.adult + q.child;
  const amount = () => NZ.orderTotal(q);
  const LOGO = {bkash: "images/payments/bkash.svg", rocket: "images/payments/rocket.svg", nagad: "images/payments/nagad.png"};
  const steps = n => `<div class="k-steps" aria-hidden="true">${[1, 2, 3].map(i => `<span class="${i <= n ? "on" : ""}"></span>`).join("")}</div>`;

  function choose() {
    const left = leftOf(days[0]);
    if (left <= 0) return `<div class="k-center"><h1>${L("আজকের টিকিট শেষ", "Today is sold out")}</h1><p class="sub">${L("দৈনিক সীমা পূর্ণ হয়েছে। অনলাইনে অন্য দিনের টিকিট কাটুন।", "The daily limit is reached. Book another day online.")}</p></div>`;
    const row = (k, bn, en, sub_bn, sub_en) => `<div class="k-row"><div><b>${L(bn, en)}</b><small>${L(sub_bn, sub_en)}</small></div>
      <div class="k-step"><button type="button" data-q="${k}" data-d="-1" ${q[k] <= 0 ? "disabled" : ""} aria-label="${L("কমান", "Fewer")}">−</button><output>${num(q[k])}</output><button type="button" data-q="${k}" data-d="1" ${q[k] >= 10 ? "disabled" : ""} aria-label="${L("বাড়ান", "More")}">+</button></div></div>`;
    return `${steps(1)}<h1>${L("আজকের টিকিট কাটুন", "Buy today's ticket")}</h1><p class="sub">${L("দর্শনার্থীর সংখ্যা বেছে নিন", "Choose the number of visitors")}</p>
      ${row("adult", "প্রাপ্তবয়স্ক", "Adult", "জনপ্রতি " + tk(PRICE.adult), tk(PRICE.adult) + " each")}
      ${row("child", "শিশু (৩–১২ বছর)", "Child (3–12)", "জনপ্রতি " + tk(PRICE.child), tk(PRICE.child) + " each")}
      <p class="k-note">${L("প্রাণী জাদুঘর টিকিটের মধ্যেই অন্তর্ভুক্ত। শিক্ষার্থী ও প্রতিবন্ধী ব্যক্তির টিকিট কাউন্টারে পাওয়া যাবে।", "The museum is included. Student and disability tickets are sold at the counter.")}</p>
      <div class="k-total"><div><span class="sub" style="margin:0">${L("মোট", "Total")}</span><strong style="display:block">${tk(amount())}</strong></div>
        <button class="btn btn-red k-btn" type="button" data-act="next" ${persons() === 0 ? "disabled" : ""}>${L("এগিয়ে যান", "Continue")}</button></div>`;
  }

  function pay() {
    const m = (key, bn, en) => `<button type="button" class="k-method" data-m="${key}">${LOGO[key] ? `<img src="${LOGO[key]}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'logo-text nagad',textContent:'নগদ'}))">` : ""}${key === "card" ? `<span style="display:flex;gap:8px;align-items:center"><img src="images/payments/visa.svg" alt="" style="height:22px"><img src="images/payments/mastercard.svg" alt="" style="height:30px"><img src="images/payments/amex.svg" alt="" style="height:30px"></span>` : ""}<span>${L(bn, en)}</span></button>`;
    return `${steps(2)}<h1>${L("কীভাবে পরিশোধ করবেন?", "How would you like to pay?")}</h1><p class="sub">${L(`মোট ${tk(amount())} · ${num(persons())} জন`, `Total ${tk(amount())} · ${persons()} visitors`)}</p>
      <div class="k-methods">${m("bkash", "বিকাশ", "bKash")}${m("nagad", "নগদ", "Nagad")}${m("rocket", "রকেট", "Rocket")}${m("card", "কার্ড", "Card")}</div>
      <button class="btn btn-line k-btn" type="button" data-act="back" style="margin-top:22px">← ${L("পেছনে", "Back")}</button>`;
  }

  function paying() {
    const card = method === "card";
    return `${steps(2)}<div class="k-center"><span class="demo-tag">${L("ডেমো পেমেন্ট · কোনো টাকা কাটা হবে না", "Demo payment · no money is taken")}</span>
      <h1>${card ? L("কার্ড ট্যাপ করুন বা ঢোকান", "Tap or insert your card") : L("ফোন দিয়ে QR স্ক্যান করুন", "Scan the QR with your phone")}</h1>
      <p class="sub">${esc(NZ.methodName(method))} · ${tk(amount())}</p>
      ${card ? "" : `<div class="qr">${NZ.qrSvg("DEMO-KIOSK-PAY|" + method + "|" + amount())}</div>`}
      <div class="spinner"></div>
      <button class="btn btn-green k-btn" type="button" data-act="paid">${L("পেমেন্ট নিশ্চিত হয়েছে (ডেমো)", "Payment confirmed (demo)")}</button>
      <button class="btn btn-line" type="button" data-act="back">${L("বাতিল", "Cancel")}</button></div>`;
  }

  function done() {
    const s = Math.max(0, Math.ceil((resetAt - Date.now()) / 1000));
    return `${steps(3)}<div class="k-center"><h1>${L("টিকিট প্রিন্ট হচ্ছে", "Printing your ticket")}</h1>
      <div class="k-printing"><i></i></div>
      <div class="qr">${NZ.qrSvg(NZ.payload(ticket))}</div>
      <p style="font-family:ui-monospace,Menlo,monospace;font-size:24px;font-weight:700">${esc(ticket.id)}</p>
      <p class="sub">${L(`নিচের স্লট থেকে টিকিট নিন। ${num(ticket.persons)} জন প্রবেশ করতে পারবেন।`, `Take your ticket from the slot below. It admits ${ticket.persons}.`)}</p>
      <button class="btn btn-red k-btn" type="button" data-act="restart">${L("শেষ", "Done")}</button>
      <p class="k-note" id="countdown">${L(`${num(s)} সেকেন্ড পরে স্ক্রিন নতুন করে শুরু হবে`, `The screen restarts in ${s} seconds`)}</p></div>`;
  }

  function render() {
    const body = step === "choose" ? choose() : step === "pay" ? pay() : step === "paying" ? paying() : done();
    $("#k").innerHTML = body;
  }
  function restart() {
    clearInterval(timer);
    step = "choose"; q = {adult: 1, child: 0}; method = null; ticket = null;
    render();
  }
  function touch() {
    clearTimeout(idleTimer);
    if (step !== "choose" && step !== "done") idleTimer = setTimeout(restart, IDLE_S * 1000);
  }

  $("#k").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    if (b.dataset.q) q[b.dataset.q] = Math.max(0, Math.min(10, q[b.dataset.q] + Number(b.dataset.d)));
    else if (b.dataset.m) { method = b.dataset.m; step = "paying"; }
    else if (b.dataset.act === "next") step = "pay";
    else if (b.dataset.act === "back") step = step === "paying" ? "pay" : "choose";
    else if (b.dataset.act === "paid") {
      if (persons() > leftOf(days[0])) { step = "choose"; render(); return; }
      ticket = NZ.issueTicket({date: ymd(new Date()), adult: q.adult, child: q.child, method, channel: "kiosk", point: "K1"});
      step = "done"; resetAt = Date.now() + RESET_S * 1000;
      clearInterval(timer);
      timer = setInterval(() => {
        const s = Math.max(0, Math.ceil((resetAt - Date.now()) / 1000));
        const c = $("#countdown"); if (c) c.textContent = L(`${num(s)} সেকেন্ড পরে স্ক্রিন নতুন করে শুরু হবে`, `The screen restarts in ${s} seconds`);
        if (s === 0) restart();
      }, 1000);
    }
    else if (b.dataset.act === "restart") { restart(); return; }
    touch();
    render();
  });

  NZ.onStore(() => { if (step === "choose") render(); });
  NZ.onLang(render);
  NZ.start();
})();
