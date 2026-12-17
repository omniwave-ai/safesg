import { copy } from "./copy.js";
document.documentElement.classList.add("copy-enabled");
document.addEventListener("click", (event) => {
  const button = event.target.closest(".copy-record");
  if (!button) return;
  const container = button.closest(".record-citation");
  copy(
    container.querySelector(".citation-text").textContent,
    container.querySelector('[role="status"]'),
    "Citation copied.",
  );
});
