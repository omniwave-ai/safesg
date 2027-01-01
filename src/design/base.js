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
  if (location.pathname.includes("/analysis/")) view = "analysis-article";
  if (location.pathname.includes("/reports/")) view = "reports/" + path;
  if (main.querySelector(".collection-page")) view = "collections";
  if (view === "index") view = "register";
  if (main.matches("article.detail") || main.querySelector("article.detail"))
    view = "incident";
  else if (
    path.startsWith("organisations/") ||
    main.querySelector(".organisation-title")
  )
    view = "organisation";
  // In the static directory, #register and #archive are anchors, not app routes.
  else if (path !== "read" && document.querySelector("#content") && hash) view = hash;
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
  window.sgEnrol?.(main, view);
  if (view !== "collections") trail(main, view);
  access(main);
}
window.sgPaint = paint;
function start() {
  // Old bookmarks pointed to full copies of these pages in the static list.
  if (document.querySelector(".index-routes")) {
    const redirect = () => {
      const target = document.getElementById(location.hash.slice(1));
      if (target?.closest(".index-routes") && target.href) location.replace(target.href);
    };
    redirect();
    window.addEventListener("hashchange", redirect);
  }
  if (location.protocol === "file:")
    for (const a of document.querySelectorAll("a[data-file-href]"))
      a.setAttribute("href", a.dataset.fileHref);
  navigation();
  paint();
  const focus = document.activeElement;
  if (focus?.matches("#rows .item")) focus.scrollIntoView({ block: "nearest" });
  new MutationObserver(paint).observe(document.body, { childList: true });
  const m = document.querySelector("#content");
  if (m) new MutationObserver(paint).observe(m, { childList: true });
}
window.addEventListener("hashchange", () => setTimeout(paint, 60));
// Native disclosures keep every destination available before scripting starts.
function navigation() {
  const menu = document.querySelector("header .sg-menu");
  if (!menu) return;
  const nav = menu.nextElementSibling;
  const actions = document.querySelector("header .project-links");
  const mobile = matchMedia("(max-width: 800px)");
  const groups = nav.querySelectorAll("details");
  function close() {
    menu.open = false;
    for (const group of groups) group.open = false;
  }
  function align() {
    close();
    if (mobile.matches) menu.before(actions);
    else nav.after(actions);
  }
  mobile.addEventListener("change", align);
  align();
  menu.addEventListener("toggle", () => {
    if (!menu.open) close();
  });
  function leave(event) {
    if (!menu.contains(event.target) && !nav.contains(event.target)) close();
    else for (const group of groups)
      if (!group.contains(event.target)) group.open = false;
  }
  document.addEventListener("focusin", (event) => {
    // A tap focuses the next summary before click. Collapsing the group
    // above it at that point moves the target out from under the finger.
    if (mobile.matches && event.target.closest("header nav summary")) return;
    leave(event);
  });
  for (const group of groups)
    group.addEventListener("toggle", () => {
      if (mobile.matches && group.open)
        group.querySelector("summary").scrollIntoView({ block: "nearest" });
    });
  document.addEventListener("click", (event) => {
    if (event.target.closest("a")) close();
    else leave(event);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const active = nav.querySelector("details[open]") || (menu.open && menu);
    if (!active) return;
    active.open = false;
    active.querySelector("summary").focus();
  });
  const compact = matchMedia("(max-width: 640px)");
  function footerGroups() {
    for (const section of document.querySelectorAll(".foot-links details"))
      section.open = !compact.matches || section.contains(document.activeElement);
  }
  compact.addEventListener("change", footerGroups);
  footerGroups();
  // Static sections have no app router to mark the active destination.
  if (!document.querySelector("#content")) {
    const current = location.pathname.replace(/\.html$/, "");
    for (const a of nav.querySelectorAll("a")) {
      const path = new URL(a.href).pathname.replace(/\.html$/, "");
      if (path === current) a.setAttribute("aria-current", "page");
      else if (path === "/analysis" && current.startsWith("/analysis/"))
        a.setAttribute("aria-current", "true");
    }
  }
}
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
      "reports/2026-q4": "Q4 2026",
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
            : (location.pathname.match(/\/(incidents|organisations|reports|analysis)\//)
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
  if (view === "analysis-article") parts.push(["Analysis", local ? "../analysis.html" : "/analysis"]);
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
    const back = main.querySelector("a.return");
    const from = back?.textContent
      .replace(/[←→]/g, "")
      .trim()
      .replace(/^Back to (SafeSG )?/i, "");
    if (back && from)
      parts.push([from[0].toUpperCase() + from.slice(1), back.href]);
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
    if (!plot) return;
    if (main.querySelector(".timeline-heading"))
      window.sgTimelinePicker?.(plot);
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
