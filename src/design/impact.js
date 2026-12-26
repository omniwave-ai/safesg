// Keep the existing renderer, selection, deep links and exports in both views.
(() => {
  const narrow = matchMedia("(max-width: 760px)");
  const installed = new WeakSet();
  function setMode(body, rows) {
    const grid = body?.querySelector("#impact-grid");
    if (grid && rows !== grid.classList.contains("labelled")) {
      body.querySelector(".matrix-toggle").click();
    }
  }
  function prepare(body) {
    const grid = body.querySelector("#impact-grid");
    if (!grid || grid.closest(".sg-matrix-scroll")) return;
    const scroller = document.createElement("div");
    scroller.className = "sg-matrix-scroll";
    grid.before(scroller);
    scroller.append(grid);
    const hint = document.createElement("p");
    hint.className = "sg-matrix-hint";
    hint.id = "sg-matrix-hint";
    hint.textContent = "Scroll sideways for more harm ratings.";
    scroller.before(hint);
    const toggle = body.querySelector(".matrix-toggle");
    function sync() {
      const rows = grid.classList.contains("labelled");
      const scrollable =
        !rows && scroller.scrollWidth > scroller.clientWidth + 1;
      hint.hidden = !scrollable;
      if (scrollable) {
        scroller.tabIndex = 0;
        scroller.setAttribute("role", "region");
        scroller.setAttribute("aria-label", "Harm ratings by number of people");
        scroller.setAttribute("aria-describedby", hint.id);
      } else {
        for (const key of [
          "role",
          "tabindex",
          "aria-label",
          "aria-describedby",
        ])
          scroller.removeAttribute(key);
        scroller.scrollLeft = 0;
      }
    }
    toggle.addEventListener("click", sync);
    // The application remembers manual choices as the sector changes.
    // Reapply the default only on first load or a change of breakpoint.
    if (!body.dataset.sgImpactReady) {
      body.dataset.sgImpactReady = "true";
      setMode(body, narrow.matches);
    }
    sync();
  }
  narrow.addEventListener("change", (e) =>
    setMode(document.querySelector("#impact-body"), e.matches),
  );
  window.sgImpact = (main) => {
    const body = main.querySelector("#impact-body");
    if (!body || installed.has(body)) return;
    installed.add(body);
    new MutationObserver(() => prepare(body)).observe(body, {
      childList: true,
    });
    prepare(body);
  };
})();
