"use strict";
/* Ticket confirmation: one QR for the whole group. */
(() => {
  const {$, L, num, tk, esc, longDate, parseYmd} = NZ;
  const params = new URLSearchParams(location.search);
  const wanted = params.get("id") || decodeURIComponent(location.hash.slice(1)) || (NZ.session.get("nz-last-ticket") || "");
  const t = NZ.tickets.find(wanted);
  const isNew = params.get("new") === "1" || NZ.session.get("nz-new-ticket") === wanted;

  if (!t) {
    $("#ticketLayout").hidden = true;
    $("#noTicket").hidden = false;
    NZ.start();
    return;
  }

  $("#qr").innerHTML = NZ.qrSvg(NZ.payload(t));
  $("#qr").setAttribute("role", "img");

  function render() {
    $("#successText").textContent = isNew
      ? L(`পেমেন্ট সফল হয়েছে। ${NZ.maskPhone(t.phone)} নম্বরে টিকিট পাঠানো হয়েছে।`, `Payment successful. Your ticket was sent to ${NZ.maskPhone(t.phone)}.`)
      : L("এটি আপনার সংরক্ষিত টিকিট।", "This is your saved ticket.");
    $("#qr").setAttribute("aria-label", L("প্রবেশের QR কোড", "Entry QR code"));
    $("#tno").textContent = t.id;
    const rows = [
      [L("প্রবেশের তারিখ", "Date of visit"), longDate(parseYmd(t.date))],
      [L("দর্শনার্থী", "Visitors"), [
        t.adult ? L(`${num(t.adult)} প্রাপ্তবয়স্ক`, `${num(t.adult)} adult`) : "",
        t.child ? L(`${num(t.child)} শিশু`, `${num(t.child)} child`) : "",
        t.infant ? L(`${num(t.infant)} জন ৩ বছরের কম`, `${num(t.infant)} under 3`) : "",
      ].filter(Boolean).join(", ")],
    ];
    rows.push([L("প্রাণী জাদুঘর", "Zoological museum"), L("অন্তর্ভুক্ত", "Included")]);
    rows.push([L("প্রবেশ", "Entries"), L(`একটি QR-এ ${num(t.persons)} জন`, `${num(t.persons)} people on one QR`)]);
    rows.push([L("পরিশোধিত", "Paid"), `${tk(t.amount)} · ${NZ.methodName(t.method)}`]);
    rows.push([L("লেনদেন নম্বর", "Transaction"), NZ.txnId(t)]);
    $("#tDetails").innerHTML = rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("");
    $("#tFoot").textContent = L("প্রবেশপথে QR কোডটি দেখান। সকাল ৯টা থেকে বিকেল ৫টা পর্যন্ত প্রবেশ করা যাবে।", "Show the QR code at the entrance. Entry from 9 am to 5 pm.");
  }

  NZ.onLang(render);
  NZ.start();
})();
