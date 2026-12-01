"use strict";
/* Gate and scanner: check signed QR tickets at entry lanes, stop reuse and forgeries, count exits. */
(() => {
  const {$, L, num, fmt, esc, toLatin, ymd} = NZ;
  const LANES = Array.from({length: 16}, (_, i) => "G" + (i + 1)).concat(["A1"]);
  const CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/></svg>';
  let mode = NZ.store.get("nz-gate-mode", "entry"), lane = NZ.store.get("nz-gate-lane", "G1"), result = null;
  if (!LANES.includes(lane)) lane = "G1";
  const today = () => ymd(new Date());
  const time = iso => fmt(new Date(iso), {hour: "2-digit", minute: "2-digit", hour12: false});

  /* ---------- gate log: exits and rejected scans (shared with the admin dashboard) ---------- */
  const log = {
    get() { try { const g = JSON.parse(NZ.store.get("nz-gate-log", "null")); if (g && g.date === today()) return g; } catch (e) {} return {date: today(), exits: 0, events: []}; },
    save(g) { NZ.store.set("nz-gate-log", JSON.stringify(g)); },
    event(bn, en, level) { const g = log.get(); g.events.unshift({at: new Date().toISOString(), bn, en, level}); g.events = g.events.slice(0, 50); log.save(g); },
  };
  const entriesToday = () => NZ.tickets.all().reduce((a, t) => a + (t.entries || []).filter(e => ymd(new Date(e.at)) === today()).length, 0);

  /* ---------- the check ---------- */
  function check(raw) {
    const text = String(raw || "").trim();
    const where = L("লেন ", "lane ") + lane;
    let t = null;
    const parts = text.split("|");
    if (parts[0] === "NZ1" && parts.length === 5) {
      const [, id, date, persons, sig] = parts;
      if (NZ.sign(id, date, Number(persons)) !== sig) {
        log.event(`লেন ${lane}-এ একটি পরিবর্তিত QR প্রত্যাখ্যাত।`, `Rejected a tampered QR at lane ${lane}.`, "bad");
        return {kind: "bad", bn: "অবৈধ টিকিট", en: "Invalid ticket", dbn: "QR কোডের স্বাক্ষর মেলেনি। টিকিটটি জাল বা পরিবর্তিত।", den: "The QR signature doesn't match. The ticket is forged or altered."};
      }
      t = NZ.tickets.find(id);
    } else if (text) {
      const q = text.toUpperCase().replace(/\s/g, "");
      t = NZ.tickets.find(q) || NZ.tickets.all().find(x => q.length >= 5 && x.id.endsWith(q));
    }
    if (!t) return {kind: "bad", bn: "টিকিট পাওয়া যায়নি", en: "Ticket not found", dbn: "এই নম্বরে কোনো টিকিট নেই।", den: "No ticket has this number."};
    if (t.status === "void") return {kind: "bad", bn: "বাতিল টিকিট", en: "Cancelled ticket", dbn: "এই টিকিট কাউন্টারে বাতিল করা হয়েছে।", den: "This ticket was voided at the counter.", t};
    if (t.date !== today()) return {kind: "warn", bn: "আজকের টিকিট নয়", en: "Not valid today", dbn: "এই টিকিট " + NZ.longDate(NZ.parseYmd(t.date)) + " তারিখের।", den: "This ticket is for another day.", t};
    if (NZ.config.get().lanesDown.includes(lane)) return {kind: "warn", bn: "লেন বন্ধ", en: "Lane out of service", dbn: "পাশের লেন ব্যবহার করুন।", den: "Please use the next lane.", t};
    const used = (t.entries || []).length;
    if (used >= t.persons) {
      const last = t.entries[t.entries.length - 1];
      log.event(`লেন ${lane}-এ আগে ব্যবহৃত টিকিট ${t.id} প্রত্যাখ্যাত।`, `Rejected used ticket ${t.id} at lane ${lane}.`, "warn");
      return {kind: "bad", bn: "টিকিট আগেই ব্যবহৃত", en: "Already used", dbn: `সবাই প্রবেশ করেছেন। শেষ প্রবেশ ${time(last.at)}, লেন ${last.lane}।`, den: `Everyone has entered. Last entry ${time(last.at)}, lane ${last.lane}.`, t};
    }
    const at = new Date().toISOString();
    t = NZ.tickets.update(t.id, {entries: (t.entries || []).concat([{at, lane}])});
    void where;
    return {kind: "ok", bn: "প্রবেশ করুন", en: "Welcome", dbn: `${num(t.persons)} জনের মধ্যে ${num(used + 1)} জন প্রবেশ করেছেন`, den: `Visitor ${used + 1} of ${t.persons} · gate opens`, t, at};
  }

  /* ---------- rendering ---------- */
  function resultHtml() {
    const r = result;
    if (!r) return `<div class="result"><p class="eyebrow">${L("টিকিটের অপেক্ষায়", "Waiting for a ticket")}</p><p class="big" style="color:var(--ink)">QR দেখান</p><p class="en">Show your QR to the reader</p></div>`;
    return `<div class="result ${r.kind}"><p class="big">${esc(r.bn)}</p><p class="en">${esc(r.en)}</p>
      <p class="detail">${esc(L(r.dbn, r.den))}</p>
      ${r.t ? `<p class="hint" style="font-family:ui-monospace,Menlo,monospace">${esc(r.t.id)} · ${esc(channelName(r.t))} · ${L(`${num(r.t.persons)} জন`, `${r.t.persons} visitors`)}</p>` : ""}
      ${r.at ? `<div class="photo"><span class="ph">${CAM}</span><span><b>${L("প্রবেশের ছবি সংরক্ষিত", "Entry photo saved")}</b><br><span class="hint">${esc(L(`লেন ${lane}-এর ক্যামেরা · ${time(r.at)} · টিকিটের সঙ্গে যুক্ত`, `Lane ${lane} camera · ${time(r.at)} · linked to the ticket`))}</span></span></div>` : ""}</div>`;
  }
  const channelName = t => ({online: L("অনলাইন", "Online"), counter: L("কাউন্টার", "Counter"), kiosk: L("কিওস্ক", "Kiosk")}[t.channel || "online"]);

  function quickHtml() {
    const list = NZ.tickets.all().filter(t => t.date === today()).slice(0, 8);
    if (!list.length) return `<p class="hint">${L("আজকের কোনো টিকিট এখনো নেই। ওয়েবসাইট, কাউন্টার বা কিওস্ক থেকে একটি কিনুন।", "No tickets for today yet. Buy one on the website, counter or kiosk.")}</p>`;
    return list.map(t => `<button type="button" data-id="${esc(t.id)}"><span class="mono">${esc(t.id)}</span><span class="hint">${esc(channelName(t))} · ${L(`${num((t.entries || []).length)}/${num(t.persons)} প্রবেশ`, `${(t.entries || []).length}/${t.persons} in`)}${t.status === "void" ? " · " + L("বাতিল", "void") : ""}</span></button>`).join("")
      + `<button type="button" data-forge="1" style="border-color:var(--red);color:var(--red-deep)">${L("পরিবর্তিত QR পরীক্ষা করুন", "Try a tampered QR")}</button>`;
  }

  function render() {
    $("#gateTitle").textContent = mode === "exit" ? L("বের হওয়ার লেন", "Exit lane") : L(`প্রবেশ লেন ${lane}`, `Entry lane ${lane}`);
    $("#mode").value = mode;
    $("#lane").innerHTML = LANES.map(l => `<option value="${l}" ${l === lane ? "selected" : ""}>${l === "A1" ? L("A1 · প্রতিবন্ধীবান্ধব", "A1 · accessible") : l}</option>`).join("");
    $("#laneField").hidden = mode === "exit";
    $("#entryView").hidden = mode === "exit";
    $("#exitView").hidden = mode !== "exit";
    const down = NZ.config.get().lanesDown.includes(lane);
    $("#laneDown").hidden = !down;
    $("#laneDown").className = "banner bad";
    $("#laneDown").textContent = L(`লেন ${lane} অ্যাডমিন ড্যাশবোর্ডে বন্ধ হিসেবে চিহ্নিত।`, `Lane ${lane} is marked out of service on the admin dashboard.`);
    $("#result").innerHTML = resultHtml();
    $("#quick").innerHTML = quickHtml();
    $("#inside").textContent = num(Math.max(0, entriesToday() - log.get().exits));
  }
  const show = r => { result = r; render(); };

  $("#mode").addEventListener("change", e => { mode = e.target.value; NZ.store.set("nz-gate-mode", mode); result = null; render(); });
  $("#lane").addEventListener("change", e => { lane = e.target.value; NZ.store.set("nz-gate-lane", lane); result = null; render(); });
  $("#quick").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.forge) {
      const t = NZ.tickets.all().find(x => x.date === today());
      if (t) show(check(["NZ1", t.id, t.date, t.persons + 9, t.sig].join("|")));
      return;
    }
    const t = NZ.tickets.find(b.dataset.id);
    if (t) show(check(NZ.payload(t)));
  });
  $("#manualForm").addEventListener("submit", e => { e.preventDefault(); const v = $("#manual").value; if (v.trim()) { show(check(v)); $("#manual").select(); } });
  $("#photo").addEventListener("change", async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = "";
    if (!f) return;
    $("#result").innerHTML = `<div class="result"><div class="spinner"></div><p style="text-align:center">${L("QR পড়া হচ্ছে…", "Reading the QR…")}</p></div>`;
    try {
      const url = URL.createObjectURL(f);
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const k = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0, c.width, c.height);
      const code = window.jsQR ? jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, {inversionAttempts: "attemptBoth"}) : null;
      URL.revokeObjectURL(url);
      show(code ? check(code.data) : {kind: "warn", bn: "QR পড়া যায়নি", en: "Couldn't read the QR", dbn: "পুরো QR কোড ফ্রেমে রেখে আবার ছবি তুলুন, অথবা টিকিট নম্বর লিখুন।", den: "Take the photo again with the whole QR in frame, or type the ticket number."});
    } catch (err) { show({kind: "warn", bn: "ছবি পড়া যায়নি", en: "Couldn't read the photo", dbn: "আবার চেষ্টা করুন।", den: "Please try again."}); }
  });
  const exit = n => { const g = log.get(); g.exits += n; log.save(g); render(); };
  $("#exit1").addEventListener("click", () => exit(1));
  $("#exit5").addEventListener("click", () => exit(5));

  NZ.onStore(() => { $("#quick").innerHTML = quickHtml(); $("#inside").textContent = num(Math.max(0, entriesToday() - log.get().exits)); });
  NZ.onLang(render);
  NZ.start();
})();
