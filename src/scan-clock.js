import { copy } from "./copy.js";
import { recentDays } from "./reading.js";
import { shift } from "./model.js";
import { singaporeDay } from "./advisories.js";
import { scanStatus, scannerFooter } from "./scanner.js";

// Both the standalone evidence pages and the app load this script.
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

// Start with the edition snapshot. Offline copies never contact the service.
const row = document.querySelector(".scan-row");
const status = row.querySelector(".site-status");
const correction = document.querySelector("footer .correction");
if (correction.dataset.record)
  correction.href += "?id=" + correction.dataset.record;
const editionTime = Date.parse(row.querySelector("time")?.dateTime);
let ageTimer,
  pollTimer,
  pending,
  reachable = false;

const hosted = /^https?:$/.test(location.protocol);
if (hosted) document.documentElement.classList.add("scan-pending");
function show(word, state) {
  if (status.textContent === word) return;
  status.textContent = word;
  status.dataset.state = state;
}
function refresh() {
  clearTimeout(ageTimer);
  if (!hosted || !window.safeSGScan) return;
  const until = Number(row.dataset.deadline) - Date.now();
  document.documentElement.classList.toggle("scan-old", until < 0);
  if (until >= 0)
    ageTimer = setTimeout(refresh, Math.min(until + 1, 2147483647));
  if (!reachable) return;
  if (until < 0) show("Scan delayed", "warning");
  else if (scanStatus(window.safeSGScan).incomplete)
    show("Incomplete scan", "warning");
  else show("Scanner online", "online");
}
function apply({ site, scan }) {
  const time = Date.parse(scan?.completed);
  if (
    site !== "SafeSG" ||
    !Number.isFinite(time) ||
    time > Date.now() + 60000 ||
    time < editionTime ||
    time < Date.parse(window.safeSGScan?.completed) ||
    typeof scan.cycle_ok !== "boolean" ||
    scan.interval_hours !== 4 ||
    !Array.isArray(scan.checks) ||
    !scan.checks.length ||
    !scan.checks.every(
      (c) => typeof c?.source === "string" && typeof c.ok === "boolean",
    )
  )
    throw new Error("Invalid status");
  const changed = scan.completed !== window.safeSGScan?.completed;
  if (changed) {
    const t = document.createElement("template");
    t.innerHTML = scannerFooter(scan, "", true);
    const next = t.content.querySelector(".scan-row");
    row.dataset.deadline = next.dataset.deadline;
    row.className = next.className;
    // Keep the original link, including focus and the standalone record path.
    row.querySelector(".scan-result").innerHTML =
      next.querySelector(".scan-result").innerHTML;
    row
      .querySelector(".scan-info")
      .replaceChildren(
        status,
        next.querySelector(".scan-info").lastElementChild,
      );
    window.safeSGScan = scan;
  }
  document.documentElement.classList.remove("scan-pending");
  reachable = true;
  refresh();
  if (changed) window.dispatchEvent(new Event("safesg-scan"));
}
async function check() {
  clearTimeout(pollTimer);
  pending?.abort();
  pending = null;
  refresh();
  if (navigator.onLine === false) {
    reachable = false;
    show("Offline", "offline");
    return;
  }
  if (document.hidden) return;
  if (!status.dataset.state) show("Checking scanner", "checking");
  const request = new AbortController();
  pending = request;
  const timeout = setTimeout(() => request.abort(), 6000);
  try {
    const r = await fetch(
      row.closest("[data-nested]") ? "../status.json" : "status.json",
      {
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: request.signal,
      },
    );
    if (!r.ok) throw new Error("Unavailable");
    const data = await r.json();
    if (pending === request) apply(data);
  } catch {
    if (pending === request) {
      reachable = false;
      show(
        navigator.onLine === false ? "Offline" : "Status unavailable",
        "offline",
      );
    }
  } finally {
    clearTimeout(timeout);
    if (pending === request && !document.hidden)
      pollTimer = setTimeout(check, 60000);
  }
}
if (!hosted) {
  show("Offline copy", "local");
  document.documentElement.classList.add("offline-snapshot");
  document.addEventListener("visibilitychange", refresh);
} else {
  window.addEventListener("online", check);
  window.addEventListener("offline", check);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) check();
  });
  check();
}

// Also retire cards when an already-open tab crosses the review deadline.
function retireAdvice() {
  const day = singaporeDay();
  if (hosted) {
    const first = shift(day, 1 - recentDays);
    for (const block of document.querySelectorAll(".followups")) {
      for (const link of block.querySelectorAll("a[data-day]"))
        if (link.dataset.day < first) link.remove();
      if (!block.childElementCount) block.remove();
    }
  }
  for (const card of document.querySelectorAll(".safety-note[data-until]")) {
    if (card.dataset.until < day) card.remove();
  }
}
retireAdvice();
document.addEventListener("visibilitychange", retireAdvice);
window.addEventListener("pageshow", retireAdvice);
setInterval(retireAdvice, 60000);
