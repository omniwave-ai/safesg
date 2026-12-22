export function disclosureCount(count) {
  return `<strong>${count}</strong> ${count === 1 ? "disclosure" : "disclosures"}`;
}

// Retire disclosures from already-open tabs at Singapore midnight.
export function refreshRecent(block, first, today) {
  for (const link of block.querySelectorAll("a[data-day]")) {
    const { day } = link.dataset;
    if (day < first || day > today) link.remove();
  }
  const count = block.querySelectorAll("a[data-day]").length;
  if (!count) return block.remove();
  const label = block.querySelector(".disclosure-count");
  if (label) label.innerHTML = disclosureCount(count);
}
