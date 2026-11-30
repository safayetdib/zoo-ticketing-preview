"use strict";
/* My tickets: log in with mobile number + one-time code, then see tickets, payments and details.
   Demo: the code is shown on screen and tickets come from this browser. In the live system the
   code is sent by SMS and tickets come from the server. */
(() => {
  const {$, $$, L, num, tk, fmt, esc, toLatin, parseYmd, longDate, ymd} = NZ;
  const RESEND_S = 60;
  let pendingPhone = null, code = null, resendAt = 0, resendTimer = null, tab = "upcoming";

  const cleanPhone = v => toLatin(v).replace(/\D/g, "").slice(0, 11);
  // prefill the number last used on this device
  const savedProfile = NZ.profile.get();
  if (savedProfile && savedProfile.phone) $("#loginPhone").value = savedProfile.phone;
  ["#loginPhone", "#otp"].forEach(sel => $(sel).addEventListener("input", e => {
    const v = sel === "#otp" ? toLatin(e.target.value).replace(/\D/g, "").slice(0, 6) : cleanPhone(e.target.value);
    if (e.target.value !== v) e.target.value = v;
  }));

  /* ---------- views ---------- */
  function show() {
    const phone = NZ.auth.get();
    $("#loginView").hidden = !!phone;
    $("#accountView").hidden = !phone;
    $("#pageTitle").textContent = phone ? L("আমার অ্যাকাউন্ট", "My account") : L("আমার টিকিট", "My tickets");
    $("#pageLead").textContent = phone
      ? L("আপনার সব টিকিট, পেমেন্ট ও তথ্য এক জায়গায়।", "All your tickets, payments and details in one place.")
      : L("মোবাইল নম্বর দিয়ে লগইন করে আপনার টিকিট ও পেমেন্টের তথ্য দেখুন।", "Log in with your mobile number to see your tickets and payments.");
    if (phone) renderAccount(phone); else renderLogin();
  }

  /* ---------- login ---------- */
  function renderLogin() {
    if (!pendingPhone) return;
    $("#otpDesc").textContent = L(`${NZ.maskPhone(pendingPhone)} নম্বরে পাঠানো ৬ সংখ্যার কোডটি লিখুন।`, `Enter the 6-digit code sent to ${NZ.maskPhone(pendingPhone)}.`);
    $("#demoOtp").innerHTML = `${L("ডেমো: এসএমএসের বদলে কোডটি এখানে দেখানো হচ্ছে", "Demo: the code is shown here instead of by SMS")} <b>${esc(code)}</b>`;
    tickResend();
  }
  function tickResend() {
    const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
    const b = $("#resend");
    b.disabled = left > 0;
    b.textContent = left > 0 ? L(`আবার পাঠান (${num(left)} সেকেন্ড)`, `Resend (${left}s)`) : L("আবার কোড পাঠান", "Resend code");
    if (left === 0) clearInterval(resendTimer);
  }
  function sendCode(phone) {
    pendingPhone = phone;
    const b = new Uint32Array(1); crypto.getRandomValues(b);
    code = String(100000 + (b[0] % 900000));
    resendAt = Date.now() + RESEND_S * 1000;
    clearInterval(resendTimer); resendTimer = setInterval(tickResend, 1000);
    $("#phoneForm").hidden = true; $("#otpForm").hidden = false;
    $("#otp").value = ""; $("#otpErr").textContent = "";
    renderLogin();
    $("#otp").focus();
  }
  $("#phoneForm").addEventListener("submit", e => {
    e.preventDefault();
    const phone = cleanPhone($("#loginPhone").value);
    if (!/^01[3-9]\d{8}$/.test(phone)) {
      $("#loginErr").textContent = L("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (০১ দিয়ে শুরু)।", "Enter a valid 11-digit mobile number starting with 01.");
      $("#loginPhone").setAttribute("aria-invalid", "true"); $("#loginPhone").focus(); return;
    }
    $("#loginErr").textContent = ""; $("#loginPhone").setAttribute("aria-invalid", "false");
    sendCode(phone);
  });
  $("#otpForm").addEventListener("submit", e => {
    e.preventDefault();
    if ($("#otp").value !== code) {
      $("#otpErr").textContent = L("কোডটি মেলেনি। আবার লিখুন।", "That code doesn't match. Try again.");
      $("#otp").setAttribute("aria-invalid", "true"); $("#otp").select(); return;
    }
    NZ.auth.set(pendingPhone);
    NZ.profile.set(NZ.profile.forPhone(pendingPhone));
    pendingPhone = null; code = null; clearInterval(resendTimer);
    $("#otpForm").hidden = true; $("#phoneForm").hidden = false;
    tab = "upcoming";
    show();
    window.scrollTo({top: 0});
  });
  $("#changePhone").addEventListener("click", () => {
    $("#otpForm").hidden = true; $("#phoneForm").hidden = false; $("#loginPhone").focus();
  });
  $("#resend").addEventListener("click", () => { if (pendingPhone) sendCode(pendingPhone); });

  /* ---------- account ---------- */
  const today = ymd(new Date());
  const stateOf = t => (t.date > today ? "up" : t.date === today ? "today" : "done");
  const stateLabel = s => (s === "up" ? L("আসন্ন", "Upcoming") : s === "today" ? L("আজ", "Today") : L("শেষ হয়েছে", "Visited"));
  const LOGO = {bkash: "images/payments/bkash.svg", rocket: "images/payments/rocket.svg", nagad: "images/payments/nagad.png"};

  const ticketItem = t => {
    const d = parseYmd(t.date), s = stateOf(t);
    return `<a class="result-item" href="ticket.html#${encodeURIComponent(t.id)}">
      <span class="ri-date"><b>${num(d.getDate())}</b><span>${esc(fmt(d, {month: "short"}))}</span></span>
      <span class="ri-main"><b>${esc(t.id)}<span class="t-status ${s}">${stateLabel(s)}</span></b>
      <span>${esc(longDate(d))} · ${esc(L(`${num(t.persons)} জন`, `${num(t.persons)} ${t.persons === 1 ? "visitor" : "visitors"}`))} · ${tk(t.amount)}</span></span>
      <span class="go">${L("টিকিট দেখুন →", "View ticket →")}</span></a>`;
  };
  const empty = (msg, cta) => `<div class="empty"><img src="images/illustrations/step-qr.svg" alt="" aria-hidden="true"><p>${msg}</p>${cta ? `<a class="btn btn-red" href="index.html#book" style="margin-top:14px">${L("টিকিট কাটুন", "Buy tickets")}</a>` : ""}</div>`;

  function renderAccount(phone) {
    const mine = NZ.tickets.all().filter(t => t.phone === phone).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const upcoming = mine.filter(t => stateOf(t) !== "done").sort((a, b) => a.date.localeCompare(b.date));
    const past = mine.filter(t => stateOf(t) === "done").sort((a, b) => b.date.localeCompare(a.date));
    const latest = mine[0] || {};
    const name = (mine.find(t => t.name) || {}).name || "";
    const email = (mine.find(t => t.email) || {}).email || "";

    $("#avatar").textContent = name ? [...name.trim()][0].toUpperCase() : num(phone.slice(-2));
    $("#whoName").textContent = name ? L(`স্বাগতম, ${name}`, `Welcome, ${name}`) : L("স্বাগতম", "Welcome");
    $("#whoPhone").textContent = NZ.maskPhone(phone);
    $("#stUpcoming").textContent = num(upcoming.length);
    $("#stVisits").textContent = num(mine.length);
    $("#stSpent").textContent = tk(mine.reduce((a, t) => a + (t.amount || 0), 0));

    $("#pane-upcoming").innerHTML = upcoming.length
      ? `<div class="results" style="margin-top:0">${upcoming.map(ticketItem).join("")}</div>`
      : empty(L("কোনো আসন্ন টিকিট নেই।", "You have no upcoming tickets."), true);
    $("#pane-past").innerHTML = past.length
      ? `<div class="results" style="margin-top:0">${past.map(ticketItem).join("")}</div>`
      : empty(L("আগের কোনো ভ্রমণের টিকিট নেই।", "No past visits yet."), false);
    $("#pane-payments").innerHTML = mine.length ? `<div class="scroll-x"><table class="pay-table">
      <thead><tr><th>${L("তারিখ", "Date")}</th><th>${L("লেনদেন নম্বর", "Transaction")}</th><th>${L("টিকিট", "Ticket")}</th><th>${L("পদ্ধতি", "Method")}</th><th class="r">${L("পরিমাণ", "Amount")}</th><th>${L("অবস্থা", "Status")}</th></tr></thead>
      <tbody>${mine.map(t => {
        const when = new Date(t.createdAt);
        const logo = LOGO[t.method] ? `<img src="${LOGO[t.method]}" alt="" onerror="this.remove()">` : "";
        return `<tr><td>${esc(fmt(when, {day: "numeric", month: "short", year: "numeric"}))}<br><span style="color:var(--mut);font-size:13px">${esc(fmt(when, {hour: "2-digit", minute: "2-digit", hour12: false}))}</span></td>
          <td class="mono">${esc(NZ.txnId(t))}</td><td class="mono"><a href="ticket.html#${encodeURIComponent(t.id)}">${esc(t.id)}</a></td>
          <td>${logo}${esc(NZ.methodName(t.method))}</td><td class="r"><b>${tk(t.amount)}</b></td><td><span class="paid">${L("সফল", "Paid")}</span></td></tr>`;
      }).join("")}</tbody></table></div>
      <p class="hint" style="margin-top:12px">${L("প্রতিটি পেমেন্টের রসিদ সংশ্লিষ্ট টিকিটের পাতায় পাওয়া যাবে।", "The receipt for each payment is on its ticket page.")}</p>`
      : empty(L("এখনো কোনো পেমেন্ট নেই।", "No payments yet."), true);
    $("#pane-profile").innerHTML = `<dl class="kv" style="max-width:520px">
        <dt>${L("মোবাইল নম্বর", "Mobile number")}</dt><dd>${esc(phone)}</dd>
        <dt>${L("নাম", "Name")}</dt><dd>${esc(name || L("দেওয়া হয়নি", "Not given"))}</dd>
        <dt>${L("ইমেইল", "Email")}</dt><dd>${esc(email || L("দেওয়া হয়নি", "Not given"))}</dd>
        <dt>${L("প্রথম টিকিট", "First ticket")}</dt><dd>${mine.length ? esc(fmt(new Date(mine[mine.length - 1].createdAt), {day: "numeric", month: "long", year: "numeric"})) : "–"}</dd>
      </dl>
      <p class="hint" style="margin-top:14px">${L("নাম ও ইমেইল পরের টিকিট কাটার সময় পরিবর্তন করা যাবে।", "You can change your name and email when you buy your next ticket.")}</p>`;
    void latest;
    selectTab(tab, false);
  }

  function selectTab(name, focus) {
    tab = name;
    $$(".tabs [role=tab]").forEach(b => {
      const on = b.id === "tab-" + name;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    $$(".tab-pane").forEach(p => { p.hidden = p.id !== "pane-" + name; });
  }
  const TABS = ["upcoming", "past", "payments", "profile"];
  $(".tabs").addEventListener("click", e => { const b = e.target.closest("[role=tab]"); if (b) selectTab(b.id.slice(4), false); });
  $(".tabs").addEventListener("keydown", e => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const i = TABS.indexOf(tab), n = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
    selectTab(n, true);
  });

  $("#logout").addEventListener("click", () => { NZ.auth.clear(); show(); $("#loginPhone").focus(); });

  NZ.onLang(show);
  NZ.start();
})();
