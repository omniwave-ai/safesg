import { copy } from "./copy.js";
document.documentElement.classList.add("copy-enabled");
document.addEventListener("click", async (event) => {
  const link = event.target.closest(".record-tools .copy-link");
  if (link) {
    // Hash routes contain the reader's private search and filter context.
    // Copy only the public URL that also works outside the app.
    const current = link.closest(".detail").querySelector(".citation-current");
    const result = link.parentElement.querySelector(".link-result");
    await copy(current.href, result, "Link copied.");
    const manual = result.querySelector("input");
    if (manual) {
      manual.setAttribute("aria-label", "Copy incident link");
      manual.focus();
      manual.select();
    }
    return;
  }
  const button = event.target.closest(".copy-record");
  if (!button) return;
  const container = button.closest(".record-citation");
  copy(
    container.querySelector(".citation-text").textContent,
    container.querySelector('[role="status"]:not(.link-result)'),
    "Citation copied.",
  );
});
