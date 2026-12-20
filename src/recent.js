// Retire disclosures from already-open tabs at Singapore midnight.
export function refreshRecent(block, first, today) {
  for (const link of block.querySelectorAll("a[data-day]")) {
    const { day } = link.dataset;
    if (day < first || day > today) link.remove();
  }
  if (!block.querySelector("a[data-day]")) block.remove();
}
