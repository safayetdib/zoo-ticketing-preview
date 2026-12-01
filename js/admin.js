"use strict";
/* Admin dashboard: overview, tickets, reconciliation, settings. Reads the same tickets as the website, counter, kiosk and gate. */
(() => {
  const {$, $$, L, num, tk, fmt, esc, toLatin, ymd, days, soldOf, leftOf} = NZ;
  const LANES = Array.from({length: 16}, (_, i) => "G" + (i + 1)).concat(["A1"]);
  const TABS = ["overview", "tickets", "recon", "settings"];
  let tab = "overview", filters = {q: "", when: "today", channel: "all", status: "all"}, voidArm = null, resetArm = false, reconDate = null;
  const today = () => ymd(new Date());
  const time = iso => fmt(new Date(iso), {hour: "2-digit", minute: "2-digit", hour12: false});
  const gateLog = () => { try { const g = JSON.parse(NZ.store.get("nz-gate-log", "null")); if (g && g.date === today()) return g; } catch (e) {} return {date: today(), exits: 0, events: []}; };
  const channelName = c => ({online: L("অনলাইন", "Online"), counter: L("কাউন্টার", "Counter"), kiosk: L("কিওস্ক", "Kiosk")}[c || "online"]);
  const pointName = p => (p === "WEB" || !p ? L("অনলাইন (ওয়েব)", "Online (web)") : p.startsWith("K") ? L("কিওস্ক ", "Kiosk ") + p : p.startsWith("P") ? L("পপ-আপ ", "Pop-up ") + p : L("কাউন্টার ", "Counter ") + p);
  const payGroup = m => (m === "cash" ? "cash" : m === "card" ? "card" : "mfs");
  const stateOf = t => (t.status === "void" ? "void" : (t.entries || []).length >= t.persons ? "used" : (t.entries || []).length ? "partial" : t.date < today() ? "expired" : "valid");
  const stateTag = s => ({
    valid: `<span class="tag-sm tag-ok">${L("বৈধ", "Valid")}</span>`, partial: `<span class="tag-sm tag-warn">${L("আংশিক প্রবেশ", "Partly used")}</span>`,
    used: `<span class="tag-sm tag-mut">${L("ব্যবহৃত", "Used")}</span>`, void: `<span class="tag-sm tag-bad">${L("বাতিল", "Void")}</span>`, expired: `<span class="tag-sm tag-mut">${L("মেয়াদোত্তীর্ণ", "Expired")}</span>`,
  }[s]);

  /* ---------- overview ---------- */
  function overview() {
    const all = NZ.tickets.all();
    const sales = all.filter(t => t.status !== "void" && ymd(new Date(t.createdAt)) === today());
    const forToday = all.filter(t => t.status !== "void" && t.date === today());
    const lim = NZ.DAILY_LIMIT, sold = soldOf(days[0]), pct = Math.min(100, sold / lim * 100);
    const entries = all.flatMap(t => (t.entries || []).filter(e => ymd(new Date(e.at)) === today()));
    const g = gateLog(), inside = Math.max(0, entries.length - g.exits);
    const rev = sales.reduce((a, t) => a + t.amount, 0);
    const ch = {online: 0, counter: 0, kiosk: 0};
    forToday.forEach(t => { ch[t.channel || "online"] += t.persons; });
    const chMax = Math.max(1, ...Object.values(ch), days[0].sold);
    const pm = {cash: 0, mfs: 0, card: 0};
    sales.forEach(t => { pm[payGroup(t.method)] += t.amount; });
    const pmMax = Math.max(1, ...Object.values(pm));
    const down = NZ.config.get().lanesDown;
    // entries by hour 8..18
    const hrs = []; for (let h = 8; h <= 18; h++) hrs.push(h);
    const per = {}; hrs.forEach(h => { per[h] = 0; });
    entries.forEach(e => { const h = new Date(e.at).getHours(); if (per[h] != null) per[h]++; });
    const max = Math.max(4, ...Object.values(per)), W = 640, H = 220, pl = 40, pb = 28, bw = (W - pl - 8) / hrs.length, now = new Date().getHours();
    const y = v => 12 + (H - 12 - pb) * (1 - v / max);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("ঘণ্টাভিত্তিক প্রবেশ", "Entries by hour")}">`;
    [0, .5, 1].forEach(f => { const yy = y(max * f); svg += `<line x1="${pl}" x2="${W - 4}" y1="${yy}" y2="${yy}" stroke="#DCE6E0"/><text x="${pl - 8}" y="${yy + 4}" text-anchor="end">${num(Math.round(max * f))}</text>`; });
    hrs.forEach((h, i) => { const x = pl + i * bw + 5, yy = y(per[h]);
      svg += `<rect x="${x}" y="${yy}" width="${bw - 10}" height="${Math.max(0, H - pb - yy)}" rx="5" fill="${h === now ? "#E0263E" : "#006A4E"}"><title>${h}:00 · ${per[h]}</title></rect><text x="${x + (bw - 10) / 2}" y="${H - 8}" text-anchor="middle">${num(h > 12 ? h - 12 : h)}</text>`; });
    svg += "</svg>";
    // activity feed
    const ev = [];
    sales.forEach(t => ev.push({at: t.createdAt, level: "ok", text: L(`${pointName(t.point)}: ${num(t.persons)} জনের টিকিট, ${tk(t.amount)} (${NZ.methodName(t.method)})`, `${pointName(t.point)}: ticket for ${t.persons}, ${tk(t.amount)} (${NZ.methodName(t.method)})`)}));
    all.forEach(t => (t.entries || []).forEach(e => { if (ymd(new Date(e.at)) === today()) ev.push({at: e.at, level: "ok", text: L(`লেন ${e.lane}: ${t.id} দিয়ে প্রবেশ`, `Lane ${e.lane}: entry on ${t.id}`)}); }));
    all.filter(t => t.status === "void" && t.voidedAt && ymd(new Date(t.voidedAt)) === today()).forEach(t => ev.push({at: t.voidedAt, level: "warn", text: L(`${t.id} বাতিল করা হয়েছে`, `${t.id} was voided`)}));
    g.events.forEach(e => ev.push({at: e.at, level: e.level, text: L(e.bn, e.en)}));
    ev.sort((a, b) => b.at.localeCompare(a.at));

    return `<div class="kpis">
      <div class="panel kpi kpi-main"><p class="l">${L("আজ বিক্রি হওয়া টিকিট", "Tickets sold today")}</p><p class="v">${num(sold)}</p><div class="bar ${pct >= 100 ? "full" : pct >= 85 ? "hot" : ""}"><i style="width:${pct}%"></i></div><p class="s">${L(`দৈনিক সীমা ${num(lim)} · বাকি ${num(leftOf(days[0]))}`, `Daily limit ${num(lim)} · ${num(leftOf(days[0]))} left`)}</p></div>
      <div class="panel kpi"><p class="l">${L("এখন ভেতরে আছেন", "People inside now")}</p><p class="v">${num(inside)}</p><p class="s">${L(`${num(entries.length)} জন প্রবেশ · ${num(g.exits)} জন বের হয়েছেন`, `${num(entries.length)} entries · ${num(g.exits)} exits`)}</p></div>
      <div class="panel kpi"><p class="l">${L("আজকের আয়", "Revenue today")}</p><p class="v">${tk(rev)}</p><p class="s">${L(`${num(sales.length)}টি বিক্রি`, `${num(sales.length)} sales`)}</p></div>
      <div class="panel kpi"><p class="l">${L("প্রবেশ লেন সচল", "Entry lanes working")}</p><p class="v">${num(LANES.length - down.length)}<span style="font-size:20px;color:var(--mut)">/${num(LANES.length)}</span></p><p class="s">${down.length ? `<b style="color:var(--red-deep)">${L(`${num(down.length)}টি লেন বন্ধ`, `${num(down.length)} out of service`)}</b>` : L("সব লেন সচল", "All lanes working")}</p></div></div>
      <div class="grid2"><div class="panel chart"><div style="display:flex;justify-content:space-between;gap:10px;margin-bottom:8px"><h3 style="margin:0">${L("ঘণ্টাভিত্তিক প্রবেশ", "Entries by hour")}</h3><span class="hint">${L("চলতি ঘণ্টা লাল রঙে", "Current hour in red")}</span></div>${svg}</div>
        <div class="panel"><h3>${L("আজকের দর্শনার্থী, চ্যানেল অনুযায়ী", "Today's visitors by channel")}</h3>
          ${[["online", ch.online], ["counter", ch.counter], ["kiosk", ch.kiosk]].map(([k, n]) => `<div class="hbar"><span>${channelName(k)}</span><span class="t"><i style="width:${n / chMax * 100}%"></i></span><b>${num(n)}</b></div>`).join("")}
          <div class="hbar"><span>${L("নমুনা বিক্রি", "Sample sales")}</span><span class="t"><i style="width:${days[0].sold / chMax * 100}%;background:#9FC7B5"></i></span><b>${num(days[0].sold)}</b></div>
          <h3 style="margin-top:18px">${L("আজকের আয়, পেমেন্ট অনুযায়ী", "Today's revenue by payment")}</h3>
          ${[["cash", L("নগদ", "Cash")], ["mfs", "MFS"], ["card", L("কার্ড", "Card")]].map(([k, lb]) => `<div class="hbar"><span>${lb}</span><span class="t"><i style="width:${pm[k] / pmMax * 100}%;background:#E0263E"></i></span><b>${tk(pm[k])}</b></div>`).join("")}</div></div>
      <div class="grid2"><div class="panel"><div style="display:flex;justify-content:space-between;gap:10px;margin-bottom:12px"><h3 style="margin:0">${L("লেনের অবস্থা", "Lane status")}</h3><span class="hint">${L("ত্রুটি চিহ্নিত করতে লেনে চাপ দিন", "Tap a lane to mark a fault")}</span></div>
          <div class="lanes">${LANES.map(l => `<button type="button" class="lane ${down.includes(l) ? "down" : ""}" data-lane="${l}" aria-pressed="${down.includes(l)}">${l}</button>`).join("")}</div></div>
        <div class="panel"><h3>${L("লাইভ কার্যক্রম", "Live activity")}</h3><div class="feed">${ev.slice(0, 10).map(e => `<div><span class="dot ${e.level === "bad" ? "bad" : e.level === "warn" ? "warn" : ""}"></span><time>${esc(time(e.at))}</time><span>${esc(e.text)}</span></div>`).join("") || `<p class="hint">${L("বিক্রি ও প্রবেশ এখানে সঙ্গে সঙ্গে দেখা যাবে।", "Sales and entries appear here as they happen.")}</p>`}</div></div></div>`;
  }

  /* ---------- tickets ---------- */
  function ticketsPane() {
    const list = NZ.tickets.all().filter(t => {
      const q = filters.q.trim().toUpperCase();
      if (q && !t.id.includes(q) && !(t.phone || "").includes(toLatin(q))) return false;
      if (filters.when === "today" && t.date !== today()) return false;
      if (filters.when === "upcoming" && t.date <= today()) return false;
      if (filters.when === "past" && t.date >= today()) return false;
      if (filters.channel !== "all" && (t.channel || "online") !== filters.channel) return false;
      if (filters.status !== "all" && stateOf(t) !== filters.status) return false;
      return true;
    });
    const opt = (v, cur, label) => `<option value="${v}" ${v === cur ? "selected" : ""}>${label}</option>`;
    const rows = list.slice(0, 200).map(t => {
      const s = stateOf(t), canVoid = s === "valid";
      const act = canVoid ? `<button class="btn ${voidArm === t.id ? "btn-red" : "btn-line"} btn-sm" type="button" data-void="${esc(t.id)}">${voidArm === t.id ? L("নিশ্চিত করুন", "Confirm") : L("বাতিল", "Void")}</button>` : "";
      return `<tr><td class="mono"><a href="ticket.html?id=${encodeURIComponent(t.id)}#${encodeURIComponent(t.id)}" target="_blank" rel="noopener">${esc(t.id)}</a></td>
        <td>${esc(fmt(NZ.parseYmd(t.date), {day: "numeric", month: "short"}))}</td><td class="r">${num(t.persons)}</td><td class="r">${tk(t.amount)}</td>
        <td>${esc(NZ.methodName(t.method))}</td><td>${esc(pointName(t.point))}</td><td>${stateTag(s)}</td><td class="r">${num((t.entries || []).length)}/${num(t.persons)}</td><td class="r">${act}</td></tr>`;
    }).join("");
    return `<div class="panel"><div class="filters">
        <input class="input" id="fq" placeholder="${L("টিকিট বা মোবাইল নম্বর", "Ticket or mobile number")}" value="${esc(filters.q)}" style="min-width:220px">
        <select class="input" id="fwhen">${opt("today", filters.when, L("আজকের ভ্রমণ", "Visiting today"))}${opt("upcoming", filters.when, L("আসন্ন", "Upcoming"))}${opt("past", filters.when, L("আগের", "Past"))}${opt("all", filters.when, L("সব তারিখ", "All dates"))}</select>
        <select class="input" id="fch">${opt("all", filters.channel, L("সব চ্যানেল", "All channels"))}${opt("online", filters.channel, channelName("online"))}${opt("counter", filters.channel, channelName("counter"))}${opt("kiosk", filters.channel, channelName("kiosk"))}</select>
        <select class="input" id="fst">${opt("all", filters.status, L("সব অবস্থা", "All statuses"))}${opt("valid", filters.status, L("বৈধ", "Valid"))}${opt("partial", filters.status, L("আংশিক প্রবেশ", "Partly used"))}${opt("used", filters.status, L("ব্যবহৃত", "Used"))}${opt("void", filters.status, L("বাতিল", "Void"))}${opt("expired", filters.status, L("মেয়াদোত্তীর্ণ", "Expired"))}</select>
        <button class="btn btn-line" type="button" id="csv" style="margin-left:auto">${L("CSV ডাউনলোড", "Download CSV")}</button></div>
      <p class="hint" style="margin-bottom:10px">${L(`${num(list.length)}টি টিকিট`, `${num(list.length)} tickets`)}</p>
      ${rows ? `<div class="scroll-x"><table class="data"><thead><tr><th>${L("টিকিট", "Ticket")}</th><th>${L("ভ্রমণ", "Visit")}</th><th class="r">${L("জন", "Pax")}</th><th class="r">${L("টাকা", "Amount")}</th><th>${L("পদ্ধতি", "Method")}</th><th>${L("বিক্রয়কেন্দ্র", "Sold at")}</th><th>${L("অবস্থা", "Status")}</th><th class="r">${L("প্রবেশ", "Entered")}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty"><p>${L("এই ফিল্টারে কোনো টিকিট নেই।", "No tickets match these filters.")}</p></div>`}</div>`;
  }
  function downloadCsv() {
    const head = ["ticket", "visit_date", "persons", "adult", "child", "student", "disabled", "amount_tk", "method", "channel", "point", "status", "entered", "created_at_utc", "txn"];
    const rows = NZ.tickets.all().map(t => [t.id, t.date, t.persons, t.adult || 0, t.child || 0, t.student || 0, t.disabled || 0, t.amount, t.method, t.channel || "online", t.point || "WEB", stateOf(t), (t.entries || []).length, t.createdAt, NZ.txnId(t)]);
    const csv = [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], {type: "text/csv"}));
    a.download = `zoo-tickets-${today()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- reconciliation ---------- */
  function recon() {
    const all = NZ.tickets.all();
    const dates = [...new Set(all.map(t => ymd(new Date(t.createdAt))))].sort().reverse();
    if (!reconDate || !dates.includes(reconDate)) reconDate = dates.includes(today()) ? today() : (dates[0] || today());
    const sales = all.filter(t => t.status !== "void" && ymd(new Date(t.createdAt)) === reconDate);
    const voids = all.filter(t => t.status === "void" && ymd(new Date(t.createdAt)) === reconDate);
    const pts = {};
    sales.forEach(t => { const p = t.point || "WEB"; pts[p] = pts[p] || {n: 0, pax: 0, cash: 0, mfs: 0, card: 0}; const r = pts[p]; r.n++; r.pax += t.persons; r[payGroup(t.method)] += t.amount; });
    const tot = Object.values(pts).reduce((a, r) => ({n: a.n + r.n, pax: a.pax + r.pax, cash: a.cash + r.cash, mfs: a.mfs + r.mfs, card: a.card + r.card}), {n: 0, pax: 0, cash: 0, mfs: 0, card: 0});
    const order = Object.keys(pts).sort((a, b) => (a === "WEB") - (b === "WEB") || a.localeCompare(b));
    return `<div class="panel"><div class="filters"><label for="rdate" style="font-weight:600">${L("বিক্রির তারিখ", "Sales date")}</label>
        <select class="input" id="rdate">${(dates.length ? dates : [today()]).map(d => `<option value="${d}" ${d === reconDate ? "selected" : ""}>${esc(NZ.longDate(NZ.parseYmd(d)))}</option>`).join("")}</select></div>
      ${order.length ? `<div class="scroll-x"><table class="data"><thead><tr><th>${L("বিক্রয়কেন্দ্র", "Sales point")}</th><th class="r">${L("বিক্রি", "Sales")}</th><th class="r">${L("দর্শনার্থী", "Visitors")}</th><th class="r">${L("নগদ", "Cash")}</th><th class="r">MFS</th><th class="r">${L("কার্ড", "Card")}</th><th class="r">${L("মোট", "Total")}</th></tr></thead>
        <tbody>${order.map(p => { const r = pts[p]; return `<tr><td>${esc(pointName(p))}</td><td class="r">${num(r.n)}</td><td class="r">${num(r.pax)}</td><td class="r">${tk(r.cash)}</td><td class="r">${tk(r.mfs)}</td><td class="r">${tk(r.card)}</td><td class="r"><b>${tk(r.cash + r.mfs + r.card)}</b></td></tr>`; }).join("")}</tbody>
        <tfoot><tr><td>${L("মোট", "Total")}</td><td class="r">${num(tot.n)}</td><td class="r">${num(tot.pax)}</td><td class="r">${tk(tot.cash)}</td><td class="r">${tk(tot.mfs)}</td><td class="r">${tk(tot.card)}</td><td class="r">${tk(tot.cash + tot.mfs + tot.card)}</td></tr></tfoot></table></div>`
        : `<div class="empty"><p>${L("এই দিনে কোনো বিক্রি নেই।", "No sales on this day.")}</p></div>`}
      <div class="settings" style="margin-top:18px">
        <div class="note-box" style="margin:0"><span>${L("ট্রেজারিতে জমার নগদ:", "Cash to deposit with the treasury:")} <b>${tk(tot.cash)}</b></span></div>
        <div class="note-box" style="margin:0"><span>${L("MFS ও কার্ডের মোট প্রদানকারীর সেটেলমেন্ট রিপোর্টের সঙ্গে মেলাতে হবে:", "Match MFS and card totals against the providers' settlement reports:")} <b>${tk(tot.mfs + tot.card)}</b></span></div>
        <div class="note-box" style="margin:0"><span>${L("বাতিল টিকিট:", "Voided tickets:")} <b>${num(voids.length)}</b> ${L("(টাকা ফেরত দেওয়া হয়েছে)", "(refunded)")}</span></div>
      </div></div>`;
  }

  /* ---------- settings ---------- */
  function settings() {
    const c = NZ.config.get();
    return `<div class="settings">
      <div class="panel"><h3>${L("দৈনিক টিকিট সীমা", "Daily ticket limit")}</h3><p class="hint" style="margin-bottom:12px">${L("সব চ্যানেলে মোট কতজন দর্শনার্থী টিকিট কাটতে পারবেন।", "How many visitors can buy tickets across all channels each day.")}</p>
        <div style="display:flex;gap:8px"><input class="input" id="limit" inputmode="numeric" value="${c.dailyLimit}"><button class="btn btn-green" type="button" id="saveLimit">${L("সংরক্ষণ", "Save")}</button></div>
        <div class="chips" style="margin-top:10px">${[30000, 40000, 50000].map(v => `<button class="chip" type="button" data-limit="${v}" aria-pressed="${c.dailyLimit === v}">${num(v)}</button>`).join("")}</div>
        <p class="err" id="limitMsg" role="status" style="color:var(--green-700)"></p></div>
      <div class="panel"><h3>${L("টিকিটের মূল্য", "Ticket prices")}</h3><dl class="kv">
        <dt>${L("প্রাপ্তবয়স্ক", "Adult")}</dt><dd>${tk(NZ.PRICE.adult)}</dd><dt>${L("শিশু (৩–১২)", "Child (3–12)")}</dt><dd>${tk(NZ.PRICE.child)}</dd>
        <dt>${L("শিক্ষার্থী", "Student")}</dt><dd>${tk(NZ.PRICE.student)}</dd><dt>${L("প্রতিবন্ধী ব্যক্তি", "Person with disability")}</dt><dd>${L("বিনামূল্যে", "Free")}</dd>
        <dt>${L("৩ বছরের কম", "Under 3")}</dt><dd>${L("বিনামূল্যে", "Free")}</dd><dt>${L("প্রাণী জাদুঘর", "Zoological museum")}</dt><dd>${L("অন্তর্ভুক্ত", "Included")}</dd></dl>
        <p class="hint" style="margin-top:10px">${L("নমুনা মূল্য। চূড়ান্ত মূল্য কর্তৃপক্ষ অনুমোদন করবে।", "Sample prices. The authority approves the final tariff.")}</p></div>
      <div class="panel"><h3>${L("ডেমো তথ্য", "Demo data")}</h3><p class="hint" style="margin-bottom:12px">${L("উপস্থাপনার জন্য নমুনা বিক্রি যোগ করুন, অথবা সব মুছে নতুন করে শুরু করুন।", "Add sample sales for a presentation, or clear everything and start fresh.")}</p>
        <div style="display:grid;gap:10px"><button class="btn btn-line" type="button" id="seed">${L("আজকের নমুনা বিক্রি যোগ করুন", "Add sample sales for today")}</button>
        <button class="btn ${resetArm ? "btn-red" : "btn-line"}" type="button" id="reset">${resetArm ? L("আবার চাপ দিন, সব মুছে যাবে", "Tap again to clear everything") : L("সব ডেমো তথ্য মুছুন…", "Clear all demo data…")}</button></div></div>
    </div>`;
  }
  function seed() {
    const methods = ["cash", "cash", "bkash", "nagad", "card", "rocket"];
    const spots = [["counter", "C1"], ["counter", "C2"], ["counter", "C3"], ["kiosk", "K1"], ["online", "WEB"]];
    for (let i = 0; i < 14; i++) {
      const [channel, point] = spots[i % spots.length];
      const m = channel === "online" ? methods[2 + (i % 4)] : channel === "kiosk" ? methods[2 + (i % 3)] : methods[i % methods.length];
      const t = NZ.issueTicket({date: today(), adult: 1 + (i % 3), child: i % 2, student: channel === "counter" && i % 4 === 0 ? 1 : 0, method: m, channel, point, docChecked: true});
      if (i % 3 !== 2) {
        const n = Math.min(t.persons, 1 + (i % t.persons));
        const base = Date.now() - (14 - i) * 7 * 60000;
        NZ.tickets.update(t.id, {entries: Array.from({length: n}, (_, k) => ({at: new Date(base + k * 20000).toISOString(), lane: "G" + (1 + (i % 8))}))});
      }
    }
  }

  /* ---------- tabs and events ---------- */
  function renderPane() {
    const el = $("#pane-" + tab);
    el.innerHTML = tab === "overview" ? overview() : tab === "tickets" ? ticketsPane() : tab === "recon" ? recon() : settings();
  }
  function render() {
    $("#today").textContent = NZ.longDate(new Date()) + " · " + L("সরাসরি হালনাগাদ", "updates live");
    $$(".tabs [role=tab]").forEach(b => { const on = b.id === "tab-" + tab; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    $$(".tab-pane").forEach(p => { p.hidden = p.id !== "pane-" + tab; });
    renderPane();
  }
  $(".tabs").addEventListener("click", e => { const b = e.target.closest("[role=tab]"); if (b) { tab = b.id.slice(4); render(); } });
  $(".tabs").addEventListener("keydown", e => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    tab = TABS[(TABS.indexOf(tab) + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
    render(); $("#tab-" + tab).focus();
  });
  document.addEventListener("click", e => {
    const lane = e.target.closest("[data-lane]");
    if (lane) { const d = NZ.config.get().lanesDown, l = lane.dataset.lane; NZ.config.set({lanesDown: d.includes(l) ? d.filter(x => x !== l) : d.concat([l])}); renderPane(); return; }
    const v = e.target.closest("[data-void]");
    if (v) { if (voidArm === v.dataset.void) { NZ.tickets.update(v.dataset.void, {status: "void", voidedAt: new Date().toISOString(), voidedBy: "admin"}); voidArm = null; } else voidArm = v.dataset.void; renderPane(); return; }
    if (e.target.closest("#csv")) { downloadCsv(); return; }
    const lim = e.target.closest("[data-limit]");
    if (lim || e.target.closest("#saveLimit")) {
      const val = lim ? Number(lim.dataset.limit) : Number(toLatin($("#limit").value).replace(/\D/g, ""));
      if (val >= 100) { NZ.config.set({dailyLimit: val}); location.reload(); }
      else $("#limitMsg").textContent = L("সঠিক সংখ্যা দিন (অন্তত ১০০)।", "Enter a valid number (at least 100).");
      return;
    }
    if (e.target.closest("#seed")) { seed(); tab = "overview"; render(); return; }
    if (e.target.closest("#reset")) {
      if (!resetArm) { resetArm = true; renderPane(); setTimeout(() => { resetArm = false; if (tab === "settings") renderPane(); }, 4000); return; }
      ["nz-tickets", "nz-config", "nz-gate-log"].forEach(k => { try { localStorage.removeItem(k); } catch (err) {} });
      location.reload();
    }
  });
  document.addEventListener("input", e => { if (e.target.id === "fq") { filters.q = e.target.value; const pos = e.target.selectionStart; renderPane(); const f = $("#fq"); f.focus(); f.setSelectionRange(pos, pos); } });
  document.addEventListener("change", e => {
    if (e.target.id === "fwhen") filters.when = e.target.value;
    else if (e.target.id === "fch") filters.channel = e.target.value;
    else if (e.target.id === "fst") filters.status = e.target.value;
    else if (e.target.id === "rdate") reconDate = e.target.value;
    else return;
    renderPane();
  });

  NZ.onStore(() => { const a = document.activeElement; if (!(a && a.tagName === "INPUT")) renderPane(); });
  setInterval(() => { if (tab === "overview") renderPane(); }, 30000);
  NZ.onLang(render);
  NZ.start();
})();
