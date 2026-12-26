// Preserve the register's own filter state, permutations, links, chart and batching.
window.sgHome = function (main) {
  const get = (selector) => main.querySelector(selector);
  const tools = get(".tools.filter-row");
  const rows = get("#rows");
  const chart = get("#chart");
  const intro = get(".intro");
  if (
    !get(".timeline-heading") ||
    !tools ||
    !rows ||
    !chart ||
    !intro ||
    tools.dataset.enhanced
  )
    return;
  tools.dataset.enhanced = "true";
  const query = get("#q"),
    summary = get("#summary"),
    periods = [...main.querySelectorAll(".period")];
  const reset = get("#reset"),
    filters = get("#filters");
  const skyline = document.createElement("div");
  skyline.className = "sg-street";
  const guide = intro.querySelector(".overview a");
  if (guide) guide.parentElement.replaceChildren(guide);
  intro.prepend(skyline);
  const key = intro.querySelector(".rating-key");
  if (key) rows.after(key);
  // Every disclosure remains accessible through the list and the date picker.
  const range = document.createElement("select");
  range.setAttribute("aria-label", "Date range");
  range.id = "sg-range";
  for (const b of periods) {
    const value = b.dataset.h;
    range.add(
      new Option(value === "0" ? "All dates" : "Last " + b.textContent, value),
    );
  }
  range.onchange = () =>
    periods.find((b) => b.dataset.h === range.value)?.click();
  filters.before(range);
  get("#timeline-filters").append(get(".sorter"));
  filters.insertAdjacentHTML(
    "afterbegin",
    '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 6h18M1 14h18"/><circle cx="6" cy="6" r="2" fill="white"/><circle cx="14" cy="14" r="2" fill="white"/></svg>',
  );
  query.placeholder = "Search organisation or ID";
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
        restored = range.value;
        periods.find((b) => b.dataset.h === "0")?.click();
      } else if (restored) {
        periods.find((b) => b.dataset.h === restored)?.click();
        restored = null;
      }
    },
    true,
  );
  reset.addEventListener("click", () => {
    restored = null;
    searching = false;
  });
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.id = "sg-plot";
  toggle.setAttribute("aria-controls", "chart");
  toggle.innerHTML =
    '<svg aria-hidden="true" width="18" height="18" stroke="currentColor" stroke-width="2.5"><path d="M2 16V9M8 16V2M14 16V6"/></svg><span></span>';
  const plot = (open) => {
    chart.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.lastElementChild.textContent = open ? "Hide chart" : "View chart";
  };
  plot(!get("#clear").hidden);
  toggle.onclick = () => plot(chart.hidden);
  summary.append(toggle);
  summary.after(chart);
  const labels = document.createElement("div");
  labels.className = "sg-labels";
  labels.innerHTML =
    "<span>Listed</span><span>Organisation</span><span>What happened</span><span>Potential harm</span>";
  chart.after(labels);
  const currentDay =
    JSON.parse(document.querySelector("#payload")?.textContent || "{}").release
      ?.through || "";
  function refresh() {
    if (!tools.isConnected) return;
    range.value =
      periods.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset
        .h || "0";
    const mode = get("#basis").value;
    const dateLabel =
      {
        listed: "Listed",
        pdpc: "Published",
        news: "Disclosed",
        occurred: "Incident date",
      }[mode] || "Date";
    if (labels.firstChild.textContent !== dateLabel)
      labels.firstChild.textContent = dateLabel;
    labels.hidden = rows.dataset.total === "0";
    toggle.hidden = labels.hidden && get("#clear").hidden;
    reset.hidden =
      !query.value &&
      mode === "listed" &&
      !get("#sector").value &&
      !get("#field").value &&
      !get("#state").value &&
      get("#sort").value === "newest" &&
      range.value === "28" &&
      get("#clear").hidden;
    for (const item of rows.querySelectorAll("a.item:not(.sg-line)")) {
      item.classList.add("sg-line");
      const meta = [...item.querySelectorAll(".meta span")];
      const harm = meta.find((el) =>
        el.textContent.startsWith("Potential harm"),
      );
      const time = item.querySelector("time");
      if (!time || !harm) continue;
      const date = time.dateTime,
        year = date.slice(0, 4);
      if (
        range.value === "0" ||
        year !== currentDay.slice(0, 4) ||
        range.value === "365"
      ) {
        time.textContent = new Date(
          date.slice(0, 10) + "T00:00:00Z",
        ).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        });
      } else time.querySelector("small")?.remove();
      if (meta[0]?.textContent === "PDPC publication")
        time.append(meta.shift());
      const value = harm.textContent.split(" · ").pop();
      const rating = document.createElement("span");
      rating.className = "sg-rating";
      rating.dataset.band = value.startsWith("Very high")
        ? "very-high"
        : value.split(" ")[0].toLowerCase();
      const qualifier = value.indexOf(" (");
      const label = document.createElement("span");
      label.className = "sg-harm-label";
      label.textContent = "Potential harm · ";
      rating.append(label, qualifier > 0 ? value.slice(0, qualifier) : value);
      if (qualifier > 0) {
        const note = document.createElement("small");
        note.textContent = value.slice(qualifier + 1, -1).slice(1);
        rating.append(note);
      }
      item.append(rating);
      if (get("#sort").value === "largest") {
        const extra = meta
          .slice(1, meta.indexOf(harm))
          .map((el) => el.textContent);
        if (extra.length) {
          const pop = document.createElement("small");
          pop.textContent = extra.join(" · ");
          item.querySelector(".story-title").append(pop);
        }
      }
    }
  }
  refresh();
  new MutationObserver(refresh).observe(rows, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-total"],
  });
};
