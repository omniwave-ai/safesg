// Send only broad section names, never reader input or the current URL.
(() => {
  if (
    location.origin !== "https://breaches.01-digital.com" ||
    /^(?:\/offline|\/releases\/|\/private\/|\/crm(?:\/|$))/.test(location.pathname) ||
    window !== window.top
  )
    return;
  const key = "safesg.analytics.v1";
  let frame,
    ready = false,
    last = "";
  const sections = new Set(
    "register collections incident organisation impact quarterly notices guide patterns data research contribute about methodology releases api organisations read".split(
      " ",
    ),
  );
  const region = document.createElement("aside");
  region.setAttribute("aria-label", "Optional analytics");
  region.className = "sg-consent";
  region.innerHTML = `
    <div><strong>Analytics cookies</strong>
    <p id="sg-cookie-note">Optional. Help us understand how people use SafeSG.</p>
    <details><summary>What we measure</summary>
    <p>Google Analytics counts section views, search results opened, source clicks and signup requests. We exclude search terms, incident names and form entries. Switch off to stop measurement and clear these cookies. <a href="https://policies.google.com/technologies/partner-sites" rel="noreferrer">How Google uses data</a></p></details></div>
    <label><input type="checkbox" role="switch" aria-describedby="sg-cookie-note">Allow Google Analytics cookies</label>`;
  const input = region.querySelector("input");
  function send(event) {
    if (ready && input.checked && last)
      frame.contentWindow.postMessage(
        { event, section: last },
        location.origin,
      );
  }
  document.addEventListener("alerts-received", () => send("alert_request"));
  function action(e) {
    if (!e.isTrusted || (e.type === "auxclick" && e.button !== 1)) return;
    const a = e.target.closest("a");
    if (!a) return;
    if (a.matches("#rows a.item") && document.querySelector("#q")?.value.trim())
      send("search_result_open");
    if (
      a.matches("a[data-source], [id^='source-'] > a[target='_blank']") &&
      /^https?:$/.test(a.protocol) &&
      a.origin !== location.origin
    )
      send("source_open");
  }
  document.addEventListener("click", action, true);
  document.addEventListener("auxclick", action, true);
  document
    .querySelector("#signup")
    ?.addEventListener("quarterly-received", () => send("quarterly_request"));
  function report() {
    const view = document.body.dataset.view;
    if (!ready || !view || !input.checked) return;
    const section = sections.has(view)
      ? view
      : view.startsWith("reports/")
        ? "reports"
        : "other";
    if (last === section) return;
    last = section;
    send("page_view");
  }
  function sync() {
    let allowed = false;
    try {
      allowed = localStorage.getItem(key) === "yes";
    } catch {}
    input.checked = allowed;
    if (!allowed) {
      if (frame) {
        frame.remove();
        frame = null;
        ready = false;
        last = "";
      }
      let cookies;
      try {
        cookies = document.cookie;
      } catch {
        return;
      }
      for (const item of cookies.split(";")) {
        const name = item.trim().split("=")[0];
        if (/^safesg_ga(?:_|$)/.test(name))
          document.cookie = name + "=; Max-Age=0; Path=/; Secure; SameSite=Lax";
      }
    } else if (!frame) {
      frame = document.createElement("iframe");
      frame.hidden = true;
      frame.title = "Optional analytics";
      frame.referrerPolicy = "no-referrer";
      frame.src = "/usage";
      frame.onload = () => {
        ready = true;
        report();
      };
      document.body.append(frame);
    }
  }
  input.onchange = () => {
    try {
      localStorage.setItem(key, input.checked ? "yes" : "no");
    } catch {}
    sync();
  };
  window.addEventListener("storage", sync);
  window.addEventListener("pageshow", sync);
  new MutationObserver(report).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-view"],
  });
  document.body.append(region);
  sync();
})();
