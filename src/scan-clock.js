// The same small clock runs on the offline register and standalone records.
// The edition supplies the threshold. No polling or request for private data.
(() => {
  const row = document.querySelector(".scan-row[data-deadline]");
  if (!row) return;
  const deadline = Number(row.dataset.deadline);
  let timer;
  function refresh() {
    clearTimeout(timer);
    const until = deadline - Date.now();
    document.documentElement.classList.toggle("scan-old", until < 0);
    if (until >= 0)
      timer = setTimeout(refresh, Math.min(until + 1, 2147483647));
  }
  refresh();
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
})();

// A successful same-origin response proves reachability from this browser only.
// Local copies remain completely offline and never claim the hosted site is up.
(() => {
  const correction = document.querySelector("footer .correction");
  if (correction.dataset.record)
    correction.href += "?id=" + correction.dataset.record;
  const status = document.querySelector(".site-status");
  function show(word, state) {
    if (status.textContent === word) return;
    status.textContent = word;
    status.dataset.state = state;
  }
  if (!/^https?:$/.test(location.protocol)) {
    show("Offline copy", "local");
    return;
  }
  const url = new URL(
    correction.dataset.record ? "../status.json" : "status.json",
    location.href,
  );
  let pending, timer;
  async function check() {
    clearTimeout(timer);
    pending?.abort();
    pending = null;
    if (navigator.onLine === false) {
      show("Offline", "offline");
      return;
    }
    if (document.hidden) return;
    if (!status.dataset.state) show("Checking site", "checking");
    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), 6000);
    try {
      const r = await fetch(url, {
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: request.signal,
      });
      if (!r.ok || (await r.json()).site !== "SafeSG")
        throw new Error("Unavailable");
      if (pending === request) show("Site online", "online");
    } catch {
      if (pending === request)
        show(
          navigator.onLine === false ? "Offline" : "Site unreachable",
          "offline",
        );
    } finally {
      clearTimeout(timeout);
      if (pending === request && !document.hidden)
        timer = setTimeout(check, 60000);
    }
  }
  window.addEventListener("online", check);
  window.addEventListener("offline", check);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) check();
  });
  check();
})();
