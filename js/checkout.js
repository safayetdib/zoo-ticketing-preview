"use strict";
/* Checkout: read-only summary from the home page, contact details, payment method, demo gateway. */
(() => {
  const {$, $$, L, num, tk, fmt, esc, toLatin, PRICE, MAX_PER_TYPE, days, leftOf, longDate} = NZ;
  const HOLD_MS = 10 * 60 * 1000;
  const params = new URLSearchParams(location.search);
  // hosted previews may drop the query string, so fall back to the selection saved on the home page
  const savedSel = NZ.session.get("nz-selection");
  if (!params.get("date") && savedSel) Object.entries(savedSel).forEach(([k, v]) => params.set(k, v));
  const clampQ = v => Math.max(0, Math.min(MAX_PER_TYPE, Number.isFinite(+v) ? Math.round(+v) : 0));

  const dayIdx = NZ.dayIndex(params.get("date") || "");
  const sel = {adult: clampQ(params.get("adult")), child: clampQ(params.get("child")), infant: clampQ(params.get("infant"))};
  const persons = sel.adult + sel.child + sel.infant;
  const valid = dayIdx >= 0 && leftOf(days[dayIdx]) >= persons && sel.adult + sel.child > 0;

  if (!valid) {
    $("#payLayout").hidden = true;
    $("#noOrder").hidden = false;
    NZ.start();
    return;
  }

  const d = days[dayIdx];
  const total = NZ.orderTotal(sel);
  // hold starts once per selection; a refresh keeps the same countdown
  const holdKey = "nz-hold-" + d.key + "-" + sel.adult + "-" + sel.child + "-" + sel.infant;
  // keep the countdown across a refresh, but never reuse a hold that already ran out
  let heldAt = Number(NZ.session.get(holdKey)) || 0;
  if (!heldAt || Date.now() - heldAt >= HOLD_MS) heldAt = Date.now();
  NZ.session.set(holdKey, heldAt);
  let method = null, expired = false;
  const F = {phone: $("#phone"), name: $("#name"), email: $("#email")};
  /* ---------- prefill: logged-in account, then this visit, then details saved on this device ---------- */
  const authed = NZ.auth.get();
  const pre = (authed && NZ.profile.forPhone(authed)) || NZ.session.get("nz-contact") || NZ.profile.get();
  const prefillSource = authed ? "account" : pre ? "device" : null;
  if (pre) { F.phone.value = pre.phone || ""; F.name.value = pre.name || ""; F.email.value = pre.email || ""; }
  function renderPrefill() {
    const on = !!prefillSource && !!F.phone.value;
    $("#prefill").hidden = !on;
    if (!on) return;
    $("#prefillText").textContent = prefillSource === "account"
      ? L("আপনার অ্যাকাউন্ট থেকে তথ্য পূরণ করা হয়েছে। প্রয়োজনে পরিবর্তন করুন।", "Filled in from your account. Change anything if you need to.")
      : L("আগের বুকিংয়ের তথ্য দিয়ে পূরণ করা হয়েছে। প্রয়োজনে পরিবর্তন করুন।", "Filled in from your last booking. Change anything if you need to.");
  }
  $("#clearSaved").addEventListener("click", () => {
    NZ.profile.clear(); NZ.session.del("nz-contact");
    F.phone.value = ""; F.name.value = ""; F.email.value = "";
    $("#prefill").hidden = true; $("#remember").checked = false; F.phone.focus();
  });

  function render() {
    $("#sumMonth").textContent = fmt(d.date, {month: "short"});
    $("#sumDay").textContent = num(d.date.getDate());
    $("#sumDate").textContent = longDate(d.date);
    $("#sumLeft").textContent = L(`${num(persons)} জন দর্শনার্থী`, `${num(persons)} ${persons === 1 ? "visitor" : "visitors"}`);
    const lines = [];
    if (sel.adult) lines.push([L(`প্রাপ্তবয়স্ক × ${num(sel.adult)}`, `Adult × ${num(sel.adult)}`), tk(sel.adult * PRICE.adult)]);
    if (sel.child) lines.push([L(`শিশু × ${num(sel.child)}`, `Child × ${num(sel.child)}`), tk(sel.child * PRICE.child)]);
    if (sel.infant) lines.push([L(`৩ বছরের কম × ${num(sel.infant)}`, `Under 3 × ${num(sel.infant)}`), L("বিনামূল্যে", "Free")]);
    lines.push([L("প্রাণী জাদুঘর", "Zoological museum"), L("অন্তর্ভুক্ত", "Included")]);
    $("#lines").innerHTML = lines.map(([a, b]) => `<li><span>${a}</span><span>${b}</span></li>`).join("");
    $("#sumTotal").textContent = tk(total);
    $("#payBtn").textContent = L(`${tk(total)} পরিশোধ করুন`, `Pay ${tk(total)}`);
    if (expired) renderExpired();
    $$(".pm").forEach(b => b.setAttribute("aria-checked", String(b.dataset.m === method)));
    renderPrefill();
    tick();
  }

  /* ---------- hold timer ---------- */
  function renderExpired() {
    $("#hold span").textContent = L("সময় শেষ। টিকিট আর সংরক্ষিত নেই।", "Time is up. Your tickets are no longer held.");
    $("#holdTime").innerHTML = `<a class="btn btn-red hold-cta" href="index.html#book">${L("হোমপেজে গিয়ে আবার টিকিট কাটুন", "Back to the home page to book again")}</a>`;
    $("#payBtn").textContent = L("হোমপেজে গিয়ে আবার টিকিট কাটুন", "Back to the home page to book again");
    $("#payBtn").disabled = false;
  }
  function tick() {
    const left = Math.max(0, heldAt + HOLD_MS - Date.now());
    const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
    $("#holdTime").textContent = num(m) + ":" + (NZ.lang === "bn" ? num(s).padStart(2, "০") : String(s).padStart(2, "0"));
    if (left === 0 && !expired) {
      expired = true;
      clearInterval(timer);
      NZ.session.del(holdKey);
      $("#hold").classList.add("expired");
      renderExpired();
    }
  }
  const timer = setInterval(tick, 1000);

  /* ---------- contact ---------- */
  F.phone.addEventListener("input", () => {
    const v = toLatin(F.phone.value).replace(/\D/g, "").slice(0, 11);
    if (F.phone.value !== v) F.phone.value = v;
    if ($("#phoneErr").textContent) validate(false);
  });
  const contact = () => ({phone: toLatin(F.phone.value).replace(/\D/g, ""), name: F.name.value.trim(), email: F.email.value.trim()});

  /* ---------- method ---------- */
  $("#methods").addEventListener("click", e => {
    const b = e.target.closest(".pm"); if (!b) return;
    method = b.dataset.m;
    $("#methodErr").textContent = "";
    $$(".pm").forEach(x => x.setAttribute("aria-checked", String(x === b)));
  });
  $("#methods").addEventListener("keydown", e => {
    if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(e.key)) return;
    e.preventDefault();
    const list = $$(".pm"), i = Math.max(0, list.findIndex(x => x.dataset.m === method));
    const n = list[(i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : list.length - 1)) % list.length];
    n.click(); n.focus();
  });

  function validate(focus) {
    const c = contact();
    let first = null;
    const phoneOk = /^01[3-9]\d{8}$/.test(c.phone);
    $("#phoneErr").textContent = phoneOk ? "" : L("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (০১ দিয়ে শুরু)।", "Enter a valid 11-digit mobile number starting with 01.");
    F.phone.setAttribute("aria-invalid", String(!phoneOk));
    if (!phoneOk) first = F.phone;
    const emailOk = !c.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email);
    $("#emailErr").textContent = emailOk ? "" : L("সঠিক ইমেইল ঠিকানা দিন, অথবা ঘরটি খালি রাখুন।", "Enter a valid email address, or leave it empty.");
    F.email.setAttribute("aria-invalid", String(!emailOk));
    if (!emailOk) first = first || F.email;
    if (!method) { $("#methodErr").textContent = L("একটি পেমেন্ট পদ্ধতি বেছে নিন।", "Choose a payment method."); first = first || $("#methods"); }
    $("#formErr").textContent = first ? L("কিছু তথ্য বাকি আছে।", "Some details are missing.") : "";
    if (first && focus) { first.scrollIntoView({behavior: "smooth", block: "center"}); if (first.focus) first.focus({preventScroll: true}); }
    return !first;
  }

  /* ---------- demo gateway ---------- */
  const gw = $("#gateway");
  let lastFocus = null;
  function openGateway() {
    lastFocus = document.activeElement;
    $("#gwClose").hidden = false;
    $("#gwTitle").textContent = NZ.methodName(method);
    $("#gwBody").innerHTML = `
      <span class="demo-tag">${L("ডেমো পেমেন্ট · কোনো টাকা কাটা হবে না", "Demo payment · no money is taken")}</span>
      <p style="color:var(--mut)">${L("জাতীয় চিড়িয়াখানা, টিকিট মূল্য", "Bangladesh National Zoo, ticket payment")}</p>
      <div class="amount-big">${tk(total)}</div>
      <p style="font-size:15px;color:var(--mut)">${esc(L(`চালু ব্যবস্থায় এখানে ${NZ.methodName(method)}-এর নিরাপদ পেমেন্ট পেজ খুলবে। প্রদানকারী নিশ্চিত করার পরেই টিকিট তৈরি হবে।`, `In the live system, ${NZ.methodName(method)}'s secure payment page opens here. The ticket is issued only after the provider confirms.`))}</p>
      <button type="button" class="btn btn-green" id="gwConfirm" style="width:100%">${L("পেমেন্ট নিশ্চিত করুন", "Confirm payment")}</button>
      <button type="button" class="btn btn-line" id="gwCancel" style="width:100%">${L("বাতিল", "Cancel")}</button>`;
    gw.hidden = false;
    $("#gwConfirm").focus();
    $("#gwConfirm").addEventListener("click", confirmPay);
    $("#gwCancel").addEventListener("click", closeGateway);
  }
  function closeGateway() { gw.hidden = true; if (lastFocus) lastFocus.focus(); }
  $("#gwClose").addEventListener("click", closeGateway);
  gw.addEventListener("keydown", e => { if (e.key === "Escape") closeGateway(); });

  async function confirmPay() {
    $("#gwClose").hidden = true;
    $("#gwBody").innerHTML = `<div class="spinner" role="status" aria-label="${L("যাচাই হচ্ছে", "Processing")}"></div><p style="text-align:center">${L("পেমেন্ট যাচাই হচ্ছে…", "Confirming payment…")}</p>`;
    await new Promise(r => setTimeout(r, 1600));
    if (persons > leftOf(d)) {
      $("#gwClose").hidden = false;
      $("#gwBody").innerHTML = `<p class="err">${L("দুঃখিত, এই দিনের টিকিট শেষ হয়ে গেছে।", "Sorry, this day has sold out.")}</p><a class="btn btn-red" href="index.html#book">${L("অন্য দিন বেছে নিন", "Choose another day")}</a>`;
      return;
    }
    const c = contact();
    const id = NZ.newTicketId(d.key);
    NZ.tickets.save({
      id, date: d.key, persons, sig: NZ.sign(id, d.key, persons),
      adult: sel.adult, child: sel.child, infant: sel.infant,
      amount: total, method, phone: c.phone, name: c.name, email: c.email,
      channel: "online", point: "WEB", status: "valid", entries: [],
      txn: "TX" + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, "0"),
      createdAt: new Date().toISOString(),
    });
    // paying with this number proves it is theirs, so open "My tickets" without another code
    NZ.auth.set(c.phone);
    if ($("#remember").checked) NZ.profile.set({phone: c.phone, name: c.name, email: c.email});
    else NZ.profile.clear();
    NZ.session.del(holdKey);
    clearInterval(timer);
    NZ.session.set("nz-last-ticket", id); NZ.session.set("nz-new-ticket", id);
    location.replace("ticket.html#" + encodeURIComponent(id));
  }

  $("#payBtn").addEventListener("click", () => {
    if (expired) { location.href = "index.html#book"; return; }
    if (!validate(true)) return;
    NZ.session.set("nz-contact", contact());
    openGateway();
  });

  NZ.onLang(render);
  NZ.start();
})();
