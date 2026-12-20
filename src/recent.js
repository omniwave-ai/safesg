// Keep the five-day headline and the visible links in sync at Singapore midnight.
// Status counts describe disclosures, never unique attacks or numbers of people.
export function recentSummary(statuses) {
  const n = statuses.length;
  const confirmed = statuses.filter((s) => s === "Confirmed").length;
  return [
    n + (n === 1 ? " disclosure" : " disclosures"),
    confirmed && confirmed + " confirmed",
    n - confirmed && n - confirmed + " reported",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function refreshRecent(block, first, today) {
  const statuses = [];
  for (const link of block.querySelectorAll("a[data-day]")) {
    const { day, status } = link.dataset;
    if (day < first || day > today) link.remove();
    else statuses.push(status);
  }
  if (!statuses.length) return block.remove();
  const summary = block.querySelector(".recent-summary");
  const next = recentSummary(statuses);
  if (summary && summary.textContent !== next) summary.textContent = next;
}
