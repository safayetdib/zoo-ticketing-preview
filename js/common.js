"use strict";
/* Shared helpers for every page: language, formatting, header, calendar, tariff, orders. */
window.NZ = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = {
    get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  const session = {
    get(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) {} },
  };

  let lang = store.get("nz-site-lang", "bn");
  const langSubs = [];
  const L = (bn, en) => (lang === "bn" ? bn : en);
  const loc = () => (lang === "bn" ? "bn-BD" : "en-IN");
  const num = n => new Intl.NumberFormat(loc()).format(n);
  const tk = n => "৳" + num(n);
  const fmt = (d, opts) => new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", opts).format(d);
  const toLatin = s => String(s).replace(/[০-৯]/g, c => "০১২৩৪৫৬৭৮৯".indexOf(c));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const parseYmd = s => { const [y, m, d] = String(s).split("-").map(Number); const x = new Date(y, (m || 1) - 1, d || 1); x.setHours(0, 0, 0, 0); return x; };
  const WD_BN = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"];
  const WD_BN_FULL = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];
  const longDate = d => (lang === "bn" ? WD_BN_FULL[d.getDay()] + ", " + fmt(d, {day: "numeric", month: "long", year: "numeric"}) : fmt(d, {weekday: "long", day: "numeric", month: "long", year: "numeric"}));

  /* ---------- tariff (sample) ---------- */
  const PRICE = {adult: 50, child: 20, infant: 0, student: 20, disabled: 0};
  /* ---------- settings the admin can change (kept in this browser for the demo) ---------- */
  const DEFAULT_CONFIG = {dailyLimit: 40000, lanesDown: [], internetDown: false};
  const config = {
    get() { try { return {...DEFAULT_CONFIG, ...(JSON.parse(store.get("nz-config", "null")) || {})}; } catch (e) { return {...DEFAULT_CONFIG}; } },
    set(patch) { store.set("nz-config", JSON.stringify({...config.get(), ...patch})); },
    reset() { try { localStorage.removeItem("nz-config"); } catch (e) {} },
  };
  const DAILY_LIMIT = Math.max(1, Number(config.get().dailyLimit) || 40000);
  const BOOKING_DAYS = 7;
  const MAX_PER_TYPE = 10;

  /* ---------- availability (sample; Friday and Saturday are the weekend) ---------- */
  const days = Array.from({length: BOOKING_DAYS}, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i);
    const wd = d.getDay();
    const base = wd === 5 ? DAILY_LIMIT : wd === 6 ? 36200 : 9000 + ((d.getDate() * 1373) % 7000);
    const sold = wd === 6 ? base : Math.max(0, Math.round(base * (i === 0 ? 1 : 1 - i * 0.06)));
    return {date: d, key: ymd(d), wd, sold: wd === 5 ? DAILY_LIMIT : Math.min(DAILY_LIMIT, sold)};
  });
  // sample sales plus the real tickets sold on this device for that day
  const realSold = key => tickets.all().filter(t => t.date === key && t.status !== "void").reduce((a, t) => a + (t.persons || 0), 0);
  const soldOf = d => Math.min(DAILY_LIMIT, d.sold + realSold(d.key));
  const leftOf = d => Math.max(0, DAILY_LIMIT - soldOf(d));
  const status = d => (leftOf(d) === 0 ? "out" : leftOf(d) < DAILY_LIMIT * 0.15 ? "low" : "ok");
  const firstOpen = () => Math.max(0, days.findIndex(d => leftOf(d) > 0));
  const dayIndex = key => days.findIndex(d => d.key === key);

  /* ---------- 7-day calendar component ---------- */
  function calendar(grid, rangeEl, getIndex, setIndex) {
    let builtFor = null;
    function build() {
      const first = days[0].date, last = days[days.length - 1].date;
      if (rangeEl) rangeEl.textContent = fmt(first, {day: "numeric", month: "long"}) + " – " + fmt(last, {day: "numeric", month: "long"});
      grid.innerHTML = days.map((d, i) => {
        const s = status(d);
        const full = (i === 0 ? L("আজ, ", "Today, ") : "") + (lang === "bn" ? WD_BN_FULL[d.wd] + ", " + fmt(d.date, {day: "numeric", month: "long"}) : fmt(d.date, {weekday: "long", day: "numeric", month: "long"}));
        const avail = s === "out" ? L("টিকিট শেষ", "sold out") : s === "low" ? L("অল্প টিকিট বাকি", "few tickets left") : L("টিকিট পাওয়া যাচ্ছে", "tickets available");
        const wd = i === 0 ? L("আজ", "Today") : (lang === "bn" ? WD_BN[d.wd] : fmt(d.date, {weekday: "short"}));
        const tag = s === "ok" ? "" : `<span class="st st-${s}">${s === "out" ? L("শেষ", "Full") : L("অল্প", "Few")}</span>`;
        return `<button type="button" class="cal-day${i === 0 ? " today" : ""}" role="radio" data-i="${i}" ${s === "out" ? "disabled" : ""} aria-label="${full}, ${avail}"><span class="wd">${wd}</span><span class="dn">${num(d.date.getDate())}</span>${tag}</button>`;
      }).join("");
      builtFor = lang;
    }
    function render() {
      if (builtFor !== lang) build();
      const cur = getIndex();
      $$(".cal-day", grid).forEach(b => b.setAttribute("aria-checked", String(Number(b.dataset.i) === cur)));
    }
    grid.addEventListener("click", e => {
      const b = e.target.closest(".cal-day");
      if (!b || b.disabled) return;
      setIndex(Number(b.dataset.i));
    });
    grid.addEventListener("keydown", e => {
      if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;
      let i = getIndex();
      do { i += step; } while (i >= 0 && i < days.length && leftOf(days[i]) === 0);
      if (i < 0 || i >= days.length) return;
      setIndex(i);
      const b = $(`.cal-day[data-i="${i}"]`, grid); if (b) b.focus();
    });
    return {render};
  }

  /* ---------- tickets (demo: signed locally, kept in this browser) ---------- */
  function sign(id, date, persons) {
    let h = 0x811c9dc5; const s = id + "|" + date + "|" + persons + "|NZ-DEMO-KEY";
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, "0");
  }
  function newTicketId(dateKey) {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let r = "";
    const b = new Uint8Array(5); crypto.getRandomValues(b); b.forEach(x => { r += A[x % A.length]; });
    return "NZ" + dateKey.slice(5, 7) + dateKey.slice(8, 10) + "-" + r;
  }
  const payload = t => ["NZ1", t.id, t.date, t.persons, t.sig].join("|");
  function qrSvg(text) {
    try { const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({cellSize: 4, margin: 2, scalable: true}); }
    catch (e) { return `<p class="qr-fallback">${esc(text)}</p>`; }
  }
  const tickets = {
    all() { try { return JSON.parse(store.get("nz-tickets", "[]")) || []; } catch (e) { return []; } },
    save(t) { const list = tickets.all().filter(x => x.id !== t.id); list.unshift(t); store.set("nz-tickets", JSON.stringify(list.slice(0, 500))); },
    find(id) { return tickets.all().find(t => t.id === id) || null; },
    update(id, patch) {
      const list = tickets.all(), i = list.findIndex(x => x.id === id);
      if (i < 0) return null;
      list[i] = {...list[i], ...patch};
      store.set("nz-tickets", JSON.stringify(list));
      return list[i];
    },
  };
  // one place that creates a ticket for every channel (online, counter, kiosk)
  function issueTicket(o) {
    const q = {adult: o.adult || 0, child: o.child || 0, infant: o.infant || 0, student: o.student || 0, disabled: o.disabled || 0};
    const persons = q.adult + q.child + q.infant + q.student + q.disabled;
    const id = newTicketId(o.date);
    const t = {
      id, date: o.date, persons, sig: sign(id, o.date, persons), ...q,
      amount: orderTotal(q), method: o.method, channel: o.channel || "online", point: o.point || "WEB",
      phone: o.phone || "", name: o.name || "", email: o.email || "",
      cashReceived: o.cashReceived || 0, docChecked: !!o.docChecked,
      status: "valid", entries: [],
      txn: "TX" + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, "0"),
      createdAt: new Date().toISOString(),
    };
    tickets.save(t);
    return t;
  }
  // re-render when another tab (counter, gate, kiosk, admin) changes tickets or settings
  const storeSubs = [];
  window.addEventListener("storage", e => { if (["nz-tickets", "nz-config", "nz-gate-log"].includes(e.key)) storeSubs.forEach(f => f(e.key)); });
  const onStore = f => { storeSubs.push(f); };
  /* ---------- login by mobile number (demo: kept in this browser for 30 days) ---------- */
  const AUTH_DAYS = 30;
  const auth = {
    get() {
      try {
        const a = JSON.parse(store.get("nz-user", "null"));
        if (a && a.phone && Date.now() - a.at < AUTH_DAYS * 864e5) return a.phone;
      } catch (e) {}
      return null;
    },
    set(phone) { store.set("nz-user", JSON.stringify({phone, at: Date.now()})); },
    clear() { try { localStorage.removeItem("nz-user"); } catch (e) {} },
  };
  /* ---------- saved details on this device, so visitors don't retype them ---------- */
  const profile = {
    get() { try { return JSON.parse(store.get("nz-profile", "null")) || null; } catch (e) { return null; } },
    set(p) { const cur = profile.get() || {}; store.set("nz-profile", JSON.stringify({...cur, ...p, at: Date.now()})); },
    clear() { try { localStorage.removeItem("nz-profile"); localStorage.removeItem("nz-last-qty"); } catch (e) {} },
    // details for a phone: saved profile first, then the latest ticket bought with that number
    forPhone(phone) {
      const p = profile.get();
      const t = tickets.all().find(x => x.phone === phone && (x.name || x.email)) || {};
      const same = p && p.phone === phone;
      return {phone, name: (same && p.name) || t.name || "", email: (same && p.email) || t.email || ""};
    },
  };
  const lastQty = {
    get() { try { return JSON.parse(store.get("nz-last-qty", "null")); } catch (e) { return null; } },
    set(q) { store.set("nz-last-qty", JSON.stringify(q)); },
  };

  const txnId = t => t.txn || ("TX" + NZ_hash(t.id + t.createdAt).toUpperCase().slice(0, 10));
  function NZ_hash(s) {
    let h1 = 0x811c9dc5, h2 = 0x1b873593;
    for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0; h2 = Math.imul(h2 ^ s.charCodeAt(i), 2246822507) >>> 0; }
    return h1.toString(36) + h2.toString(36);
  }

  const orderTotal = o => (o.adult || 0) * PRICE.adult + (o.child || 0) * PRICE.child + (o.student || 0) * PRICE.student;
  const maskPhone = p => (p ? p.slice(0, 3) + "•••••" + p.slice(-3) : "");
  const METHOD = {
    bkash: {bn: "বিকাশ", en: "bKash"}, nagad: {bn: "নগদ", en: "Nagad"}, rocket: {bn: "রকেট", en: "Rocket"}, card: {bn: "কার্ড", en: "Card"},
    cash: {bn: "নগদ টাকা", en: "Cash"}, mfs: {bn: "MFS QR", en: "MFS QR"},
  };
  const methodName = m => (METHOD[m] ? L(METHOD[m].bn, METHOD[m].en) : m);

  /* ---------- language ---------- */
  function applyLang() {
    $$("[data-en]").forEach(el => {
      if (el.dataset.bn === undefined) el.dataset.bn = el.textContent;
      el.textContent = lang === "en" ? el.dataset.en : el.dataset.bn;
    });
    $$("[data-en-ph]").forEach(el => {
      if (el.dataset.bnPh === undefined) el.dataset.bnPh = el.getAttribute("placeholder") || "";
      el.setAttribute("placeholder", lang === "en" ? el.dataset.enPh : el.dataset.bnPh);
    });
    document.documentElement.lang = lang;
    const b = $("#lang");
    if (b) { b.textContent = lang === "bn" ? "English" : "বাংলা"; b.setAttribute("aria-label", lang === "bn" ? "Switch to English" : "বাংলায় দেখুন"); }
    const t = document.body.dataset;
    if (t.titleBn) document.title = lang === "bn" ? t.titleBn : t.titleEn;
    langSubs.forEach(f => f());
  }
  const onLang = f => { langSubs.push(f); };

  /* ---------- header ---------- */
  function initHeader() {
    const header = $(".site-header");
    if (!header) return;
    const fixed = document.body.classList.contains("subpage");
    const onScroll = () => header.classList.toggle("solid", fixed || window.scrollY > 40);
    window.addEventListener("scroll", onScroll, {passive: true});
    onScroll();
    const menu = $("#menu"), menuBtn = $("#menuBtn");
    if (menu && menuBtn) {
      menuBtn.addEventListener("click", () => {
        const open = menu.hidden;
        menu.hidden = !open;
        menuBtn.setAttribute("aria-expanded", String(open));
        if (open) header.classList.add("solid");
      });
      menu.addEventListener("click", e => {
        if (e.target.closest("a") && window.matchMedia("(max-width: 1020px)").matches) { menu.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); }
      });
    }
    const lb = $("#lang");
    if (lb) lb.addEventListener("click", () => { lang = lang === "bn" ? "en" : "bn"; store.set("nz-site-lang", lang); applyLang(); });
  }

  /* ---------- demo switcher: jump between every screen while presenting ---------- */
  const SCREENS = [
    {group: ["দর্শনার্থী", "Visitors"], items: [
      ["index.html", "হোম পেজ", "Home page"],
      ["index.html#book", "টিকিট কাটুন", "Buy tickets"],
      ["my-ticket.html", "আমার টিকিট", "My tickets"],
    ]},
    {group: ["কর্মী", "Staff"], items: [
      ["staff.html", "স্টাফ পোর্টাল", "Staff portal"],
      ["counter.html", "টিকিট কাউন্টার", "Ticket counter"],
      ["kiosk.html", "সেলফ-সার্ভিস কিওস্ক", "Self-service kiosk"],
      ["gate.html", "গেট ও স্ক্যানার", "Gate and scanner"],
      ["admin.html", "অ্যাডমিন ড্যাশবোর্ড", "Admin dashboard"],
    ]},
  ];
  function initSwitcher() {
    if ($("#demoSwitch")) return;
    const here = (location.pathname.split("/").pop() || "index.html").toLowerCase();
    const wrap = document.createElement("div");
    wrap.className = "demo-switch";
    wrap.id = "demoSwitch";
    document.body.appendChild(wrap);
    let open = false;
    function render() {
      const cur = SCREENS.flatMap(g => g.items).find(([href]) => href === here) || SCREENS[0].items.find(([h]) => h === here.split("#")[0]);
      wrap.innerHTML = `<button type="button" class="ds-btn" aria-haspopup="true" aria-expanded="${open}" aria-controls="dsMenu">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
          <span><small>${L("ডেমো · স্ক্রিন বদলান", "Demo · switch screen")}</small><b>${esc(cur ? L(cur[1], cur[2]) : L("স্ক্রিন বেছে নিন", "Choose a screen"))}</b></span>
          <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>
        <div class="ds-menu" id="dsMenu" ${open ? "" : "hidden"}>${SCREENS.map(g => `<p class="ds-group">${L(g.group[0], g.group[1])}</p>${g.items.map(([href, bn, en]) => `<a href="${href}" ${href === here ? 'aria-current="page"' : ""}>${esc(L(bn, en))}</a>`).join("")}`).join("")}</div>`;
    }
    const setOpen = v => { open = v; render(); if (v) { const a = wrap.querySelector(".ds-menu a"); if (a) a.focus(); } };
    wrap.addEventListener("click", e => { if (e.target.closest(".ds-btn")) setOpen(!open); });
    document.addEventListener("click", e => { if (open && !e.composedPath().includes(wrap)) setOpen(false); });
    document.addEventListener("keydown", e => { if (open && e.key === "Escape") { setOpen(false); wrap.querySelector(".ds-btn").focus(); } });
    langSubs.push(render);
    render();
  }

  function start() { initHeader(); initSwitcher(); applyLang(); }

  return {
    $, $$, store, session, L, num, tk, fmt, toLatin, esc, ymd, parseYmd, longDate,
    PRICE, DAILY_LIMIT, MAX_PER_TYPE, days, leftOf, soldOf, status, firstOpen, dayIndex, calendar, config,
    sign, newTicketId, payload, qrSvg, tickets, issueTicket, onStore, orderTotal, maskPhone, methodName, auth, txnId, profile, lastQty,
    get lang() { return lang; }, onLang, applyLang, start,
  };
})();
