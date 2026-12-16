const batchSize = 25;
let observer;
export function cancelPreload() {
  observer?.disconnect();
  observer = null;
}
// Appending keeps existing rows, month headings and keyboard position intact.
// Prepare the next batch only as the reader approaches the end of the list.
export function batches(root, list, makeRow, restore = 0) {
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
    if (list.length > batchSize) root.append(controls);
    if (focus) target?.focus({ preventScroll: true });
    if (!more.hidden) {
      more.textContent =
        "Show " + Math.min(batchSize, list.length - shown) + " more";
      if ("IntersectionObserver" in window) {
        observer = new IntersectionObserver(
          (entries) => {
            if (
              !entries.some((e) => e.isIntersecting) ||
              !more.isConnected ||
              more.hidden
            )
              return;
            observer?.unobserve(more);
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
    append(batchSize, true);
  };
  append(Math.max(batchSize, Math.min(restore, list.length)), false);
}
