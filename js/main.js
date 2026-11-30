"use strict";
/* Landing page: quick booking card that hands off to the booking page. */
(() => {
  const {$, $$, L, num, tk, fmt, PRICE, DAILY_LIMIT, MAX_PER_TYPE, days, leftOf} = NZ;
  // prefill the visitor counts from the last booking on this device
  const last = NZ.lastQty.get();
  const okQ = v => Number.isInteger(v) && v >= 0 && v <= MAX_PER_TYPE;
  const state = {
    day: NZ.firstOpen(),
    adult: last && okQ(last.adult) ? last.adult : 2,
    child: last && okQ(last.child) ? last.child : 1,
  };
  if (state.adult + state.child === 0) state.adult = 1;
  const cal = NZ.calendar($("#calGrid"), $("#calRange"), () => state.day, i => { state.day = i; render(); });

  function render() {
    cal.render();
    const d = days[state.day], left = leftOf(d);
    const when = state.day === 0 ? L("আজ", "today")
      : state.day === 1 ? L("আগামীকাল", "tomorrow")
      : fmt(d.date, {day: "numeric", month: "long"}) + L(" তারিখে", "");
    $("#leftText").textContent = L(`${when} ${num(left)}টি টিকিট বাকি আছে`, `${num(left)} tickets left for ${when}`);
    $(".meter span").style.width = Math.round((d.sold / DAILY_LIMIT) * 100) + "%";
    $("#qAdult").textContent = num(state.adult);
    $("#qChild").textContent = num(state.child);
    $("#pAdult").textContent = L("জনপ্রতি " + tk(PRICE.adult), tk(PRICE.adult) + " each");
    $("#pChild").textContent = L("জনপ্রতি " + tk(PRICE.child), tk(PRICE.child) + " each");
    $("#total").textContent = tk(state.adult * PRICE.adult + state.child * PRICE.child);
    $$(".price").forEach(dd => { dd.textContent = tk(Number(dd.dataset.p)); });
    const none = state.adult + state.child === 0;
    const btn = $("#bookBtn");
    btn.setAttribute("aria-disabled", String(none));
    btn.classList.toggle("is-disabled", none);
    btn.href = `checkout.html?date=${d.key}&adult=${state.adult}&child=${state.child}`;
  }

  $$(".stepper button").forEach(b => b.addEventListener("click", () => {
    const k = b.dataset.q;
    state[k] = Math.max(0, Math.min(MAX_PER_TYPE, state[k] + Number(b.dataset.d)));
    render();
  }));

  $("#bookBtn").addEventListener("click", () => {
    if (state.adult + state.child > 0) NZ.lastQty.set({adult: state.adult, child: state.child});
    NZ.session.set("nz-selection", {date: days[state.day].key, adult: state.adult, child: state.child});
  });

  NZ.onLang(render);
  NZ.start();
})();
