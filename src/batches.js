export const batchSize = 25;
let observer;
export function cancelPreload() {
  observer?.disconnect();
  observer = null;
}
// Appending keeps existing rows, month headings and keyboard position intact.
// Keep date changes explicit. Pause after two automatic loads so the footer
// stays reachable, and always offer a button without IntersectionObserver.
export function batches(
  root,
  list,
  makeRow,
  restore = 0,
  { automatic = false, older } = {},
) {
  let autoLoads = 0;
  cancelPreload();
  let shown = 0,
    prepared;
  const controls = document.createElement("div");
  controls.className = "batch-control";
  const progress = document.createElement("span");
  progress.setAttribute("role", "status");
  const more = document.createElement("button");
  more.type = "button";
  more.setAttribute("aria-controls", root.id);
  more.className = "show-more";
  controls.append(progress, more);
  const earlier = document.createElement("button");
  if (older) {
    earlier.type = "button";
    earlier.className = "show-older";
    earlier.setAttribute("aria-controls", root.id);
    earlier.textContent = "See older incidents";
    earlier.onclick = older;
    controls.append(earlier);
  }
  const prepare = (size = batchSize) => {
    prepared = list.slice(shown, shown + size).map(makeRow);
  };
  function append(size, focus) {
    if (!prepared) prepare(size);
    const target = prepared[0]?.target;
    for (const { parent, node } of prepared) {
      if (parent && parent.parentElement !== root) root.append(parent);
      (parent || root).append(node);
    }
    shown += prepared.length;
    prepared = null;
    root.dataset.shown = String(shown);
    root.dataset.total = String(list.length);
    progress.textContent = "Showing " + shown + " of " + list.length;
    more.hidden = shown >= list.length;
    progress.hidden = list.length <= batchSize;
    earlier.hidden = !more.hidden;
    if (!progress.hidden || older) root.append(controls);
    if (focus && target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest" });
    }
    if (!more.hidden) {
      more.textContent =
        "See " + Math.min(batchSize, list.length - shown) + " more";
      if ("IntersectionObserver" in window) {
        observer = new IntersectionObserver(
          (entries, current) => {
            if (
              observer !== current ||
              !entries.some((e) => e.isIntersecting) ||
              !more.isConnected ||
              more.hidden
            )
              return;
            cancelPreload();
            if (
              automatic &&
              autoLoads < 2 &&
              !more.matches(":focus") &&
              !document.activeElement?.closest("footer")
            ) {
              autoLoads++;
              append(batchSize, false);
              return;
            }
            if (!prepared) {
              prepare();
              for (const { node } of prepared.slice(0, 3)) {
                const img = node.querySelector("img");
                if (img) img.loading = "eager";
              }
            }
          },
          { rootMargin: "450px" },
        );
        observer.observe(more);
      }
    }
  }
  more.onclick = () => {
    cancelPreload();
    autoLoads = 0;
    append(batchSize, true);
  };
  append(Math.max(batchSize, Math.min(restore, list.length)), false);
}
