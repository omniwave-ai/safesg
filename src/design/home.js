// Keep the timeline's native buttons, filters, chart, summary and grouped rows.
// A new search spans the archive. Clearing it restores the original window.
window.sgHome = function (main) {
  const query = main.querySelector("#q");
  if (
    !query ||
    !main.querySelector(".timeline-heading") ||
    query.dataset.enhanced
  )
    return;
  const panel=main.querySelector(".timeline-panel");
  if(panel){
    const toggle=document.createElement("button");
    toggle.type="button";toggle.className="compact-toggle";toggle.textContent="Compact view";
    toggle.setAttribute("aria-pressed","false");
    main.classList.remove("compact-news");
    toggle.onclick=()=>{
      const compact=main.classList.toggle("compact-news");
      toggle.setAttribute("aria-pressed",String(compact));
      toggle.textContent=compact?"Show summaries":"Compact view";
    };
    panel.after(toggle);
  }
  const news=main.querySelector(".bulletin");
  if(news){
    const setFeed=(updates)=>{
      news.querySelector(".news-roll").hidden=!updates;
      news.querySelector(".top-update").hidden=updates;
      for(const b of news.querySelectorAll("[data-feed]"))b.setAttribute("aria-pressed",String((b.dataset.feed==="updates")===updates));
      for(let sib=news.nextElementSibling;sib;sib=sib.nextElementSibling){
        if(updates){if(!sib.hidden){sib.hidden=true;sib.dataset.newsHidden="true"}}
        else if(sib.dataset.newsHidden){sib.hidden=false;delete sib.dataset.newsHidden}
      }
    };
    for(const b of news.querySelectorAll("[data-feed]"))b.onclick=()=>setFeed(b.dataset.feed==="updates");
  }
  query.dataset.enhanced = "true";
  query.placeholder = "Name or ID";
  query.setAttribute("aria-label", "Search by organisation or incident ID");
  let restored = null;
  let searching = !!query.value.trim();
  query.addEventListener(
    "input",
    () => {
      const next = !!query.value.trim();
      if (next === searching) return;
      searching = next;
      if (next) {
        restored = main.querySelector(".period[aria-pressed=true]");
        main.querySelector('.period[data-h="0"]')?.click();
      } else {
        restored?.click();
        restored = null;
      }
    },
    true,
  );
  main.querySelector("#reset").addEventListener("click", () => {
    restored = null;
    searching = false;
  });
};

// Keep the full trend in view. A native picker gives narrow bars a second,
// large touch target with the same dates, counts and drill-down behaviour.
window.sgTimelinePicker = function (plot) {
  if (
    !plot.querySelector("button.day") ||
    plot.parentElement.querySelector(".sg-date")
  )
    return;
  const days = Array.from(plot.querySelectorAll(".day:enabled"));
  const picker = document.createElement("select");
  picker.className = "sg-date";
  picker.setAttribute("aria-label", "Filter by chart date");
  picker.add(
    new Option(
      days.length ? "All dates in this range" : "No matching dates",
      "",
    ),
  );
  picker.disabled = !days.length;
  let current;
  for (const day of days) {
    const selected = day.getAttribute("aria-pressed") === "true";
    if (selected) current = day;
    const text = day.getAttribute("aria-label").split(", ")[0];
    const n = day.querySelector("b").textContent;
    picker.add(
      new Option(
        text + " · " + n + (n === "1" ? " incident" : " incidents"),
        day.dataset.i,
        false,
        selected,
      ),
    );
  }
  picker.addEventListener("change", () => {
    const target =
      picker.value === ""
        ? current
        : days.find((d) => d.dataset.i === picker.value);
    target?.click();
    queueMicrotask(() =>
      document.querySelector("#chart .sg-date")?.focus({ preventScroll: true }),
    );
  });
  plot.after(picker);
};
