const designURL = new URL(".", document.currentScript.src || location.href);
const illustration = (f) =>
  window.sgOfflineArt?.[f] || new URL("plates/" + f, designURL).href;
const sectors =
  "Retail|Technology|Education|Professional services|Community|Finance|Food services|Healthcare|Travel|Telecommunications|Recruitment|Engineering|Housing|Construction|Public services|Automotive|Security services|Media".split(
    "|",
  );
window.sgArt = (name) => {
  let el = document.createElement("div"),
    i = sectors.indexOf(name),
    special = ["Love, Bonito", "Quarterly"].indexOf(name);
  if (i < 0 && special < 0) return null;
  el.className = "sg-art";
  el.setAttribute("aria-hidden", "true");
  el.dataset.sector = name;
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = "async";
  img.width = img.height = special < 0 ? 418 : 886;
  if (special >= 0) {
    const prefix = "feature-" + special + "-";
    img.sizes = "(max-width:680px) 60vw, (max-width:1150px) 36vw, 448px";
    img.srcset =
      illustration(prefix + "448.webp") +
      " 448w, " +
      illustration(prefix + "886.webp") +
      " 886w";
    img.src = illustration(prefix + "448.webp");
  } else img.src = illustration(i + ".webp");
  el.append(img);
  return el;
};
function paint() {
  let main = document.querySelector("article.detail,main");
  if (!main) return;
  let path = location.pathname
      .replace(/\.html$/, "")
      .split("/")
      .pop(),
    hash = location.hash.slice(1).split("?")[0],
    view = path || "register";
  if (location.pathname.includes("/reports/")) view = "reports/" + path;
  if (view === "index") view = "register";
  if (main.matches("article.detail") || main.querySelector("article.detail"))
    view = "incident";
  else if (
    path.startsWith("organisations/") ||
    main.querySelector(".organisation-title")
  )
    view = "organisation";
  else if (document.querySelector("#content") && hash) view = hash;
  if (main.querySelector(".timeline-heading")) view = "register";
  document.body.dataset.view = view;
  if (view === "read")
    for (const old of [...main.querySelectorAll("h1")].slice(1)) {
      const h = document.createElement("h2");
      h.className = "sg-index-head";
      h.id = old.id;
      h.append(...old.childNodes);
      old.replaceWith(h);
    }
  if (view === "register") window.sgHome?.(main);
  if (["incident", "organisation"].includes(view)) window.sgStory?.(main, view);
  if (view === "impact") window.sgImpact?.(main);
  window.sgEditorial?.(main, view);
  trail(main, view);
  access(main);
}
window.sgPaint = paint;
function start() {
  paint();
  const focus = document.activeElement;
  if (focus?.matches("#rows .item")) focus.scrollIntoView({ block: "nearest" });
  new MutationObserver(paint).observe(document.body, { childList: true });
  const m = document.querySelector("#content");
  if (m) new MutationObserver(paint).observe(m, { childList: true });
}
window.addEventListener("hashchange", () => setTimeout(paint, 60));
function trail(main, view) {
  const old = document.querySelector(".sg-crumbs"),
    labels = {
      notices: "Notices",
      patterns: "Patterns",
      impact: "Impact",
      data: "Open data",
      about: "About",
      guide: "Breach guide",
      contribute: "Contribute",
      research: "Research",
      newsroom: "Newsroom",
      method: "Methodology",
      methodology: "Methodology",
      organisations: "Organisations",
      releases: "Releases",
      worklists: "Contributor tasks",
      sources: "Sources",
      api: "API",
      quarterly: "Quarterly",
      "reports/2026-q3": "Q3 2026",
      "reports/2026-12-19-notices": "Notice review",
      "methodology/personal-harm": "Potential harm",
      archive: "Archive",
      read: "Register",
    };
  if (view === "register") {
    old?.remove();
    return;
  }
  const local = location.protocol === "file:",
    route = (k) =>
      local
        ? (document.querySelector("#content")
            ? ""
            : (location.pathname.match(/\/(incidents|organisations|reports)\//)
                ? "../"
                : "") + "offline.html") +
          "#" +
          (k || "register")
        : "/" + k;
  const parts = [["SafeSG", route("")]],
    add = (k) => parts.push([labels[k], route(k)]);
  if (
    [
      "research",
      "organisations",
      "organisation",
      "api",
      "sources",
      "releases",
      "archive",
    ].includes(view)
  )
    add("data");
  if (view === "guide") add("notices");
  if (view === "worklists") add("contribute");
  if (view === "newsroom") add("about");
  if (view.startsWith("reports/")) add("research");
  if (view === "methodology/personal-harm") add("methodology");
  let label = labels[view] || main.querySelector("h1")?.innerText || view;
  if (view === "organisation") {
    add("organisations");
    parts.at(-1)[1] =
      main.querySelector("a.return")?.href || route("organisations");
    label = main.querySelector("h1").textContent;
  }
  if (view === "incident") {
    const org = main.querySelector(".identity a"),
      back = main.querySelector("a.return");
    const from = back?.textContent
      .replace(/[←→]/g, "")
      .trim()
      .replace(/^Back to (SafeSG )?/i, "");
    if (back && from)
      parts.push([from[0].toUpperCase() + from.slice(1), back.href]);
    if (org) parts.push([org.textContent.replace("→", "").trim(), org.href]);
    label = main.querySelector(".record-id")?.textContent || "Incident";
    const sector = main.querySelector(".sg-art")?.dataset.sector,
      identity = main.querySelector(".identity");
    if (sector && identity && !identity.querySelector(".sg-sector")) {
      const text = document.createElement("span");
      text.className = "sg-sector";
      text.textContent = sector === "Love, Bonito" ? "Retail" : sector;
      identity.append(text);
    }
  }
  const key = JSON.stringify([parts, label]);
  if (old?.dataset.key === key) return;
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "Breadcrumb");
  nav.className = "sg-crumbs";
  nav.dataset.key = key;
  for (const [title, url] of [...parts, [label, null]]) {
    if (nav.childNodes.length) {
      const sep = document.createElement("span");
      sep.textContent = "›";
      sep.setAttribute("aria-hidden", "true");
      nav.append(sep);
    }
    const a = document.createElement(url ? "a" : "span");
    if (url) a.href = url;
    else a.setAttribute("aria-current", "page");
    a.textContent = title;
    nav.append(a);
  }
  if (old) old.replaceWith(nav);
  else document.querySelector("header")?.after(nav);
}
queueMicrotask(start);
function access(main) {
  if (!document.querySelector(".sg-skip")) {
    const skip = document.createElement("a");
    skip.className = "sg-skip";
    skip.href = "#main-content";
    skip.textContent = "Skip to content";
    skip.onclick = (e) => {
      e.preventDefault();
      const target = document.querySelector("article.detail,main");
      target.focus();
      target.scrollIntoView({ block: "start" });
    };
    document.querySelector("header")?.prepend(skip);
  }
  if (!main.id) main.id = "main-content";
  document.querySelector(".sg-skip")?.setAttribute("href", "#" + main.id);
  main.tabIndex = -1;
  if (main.matches("article.detail") && !main.parentElement.closest("main"))
    main.setAttribute("role", "main");
  function charts() {
    for (const cell of main.querySelectorAll(
      "span.cell[aria-label]:not([role]),span.empty-value[aria-label]:not([role])",
    ))
      cell.setAttribute("role", "img");
    const plot = main.querySelector("#chart .plot");
    if (!plot || plot.closest(".sg-scroll")) return;
    if (main.querySelector(".timeline-heading")) {
      window.sgTimelinePicker?.(plot);
      return;
    }
    const box = document.createElement("div");
    box.className = "sg-scroll";
    const selected = plot.contains(document.activeElement)
      ? document.activeElement
      : null;
    plot.before(box);
    box.append(plot);
    if (selected) {
      box.dataset.started = "yes";
      selected.focus({ preventScroll: true });
      selected.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    const hint = document.createElement("small");
    hint.className = "sg-pan";
    hint.textContent = "Scroll sideways for more dates.";
    box.after(hint);
    plot.addEventListener("focusin", (e) => {
      if (e.target.matches(".day"))
        e.target.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    const obs = new ResizeObserver(() => {
      if (!box.isConnected) {
        obs.disconnect();
        return;
      }
      const overflowing = box.scrollWidth > box.clientWidth + 2;
      hint.hidden = !overflowing;
      box.classList.toggle("overflow", overflowing);
      if (overflowing && box.clientWidth && !box.dataset.started) {
        box.scrollLeft = box.scrollWidth;
        box.dataset.started = "yes";
      }
    });
    obs.observe(box);
  }
  if (
    main.querySelector("#chart") &&
    !main.querySelector("#chart").dataset.observed
  ) {
    const chart = main.querySelector("#chart");
    chart.dataset.observed = "yes";
    new MutationObserver(charts).observe(chart, { childList: true });
  }
  charts();
}
// Newly filtered rows replace the calendar and data-table cells.
new MutationObserver((entries) => {
  for (const entry of entries)
    for (const n of entry.addedNodes)
      if (n.nodeType === 1) {
        const selector = "span:is(.cell,.empty-value)[aria-label]:not([role])";
        if (n.matches(selector)) n.setAttribute("role", "img");
        for (const el of n.querySelectorAll(selector))
          el.setAttribute("role", "img");
      }
}).observe(document.body, { childList: true, subtree: true });
