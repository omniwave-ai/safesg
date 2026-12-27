// Only offer alerts when the subscriber service has been initialised.
// A local design preview never posts an address.
(async () => {
  const local = ["127.0.0.1", "localhost"].includes(location.hostname);
  if (
    !/^https?:$/.test(location.protocol) ||
    (!local && location.origin !== "https://breaches.01-digital.com") ||
    location.pathname.startsWith("/offline") ||
    !document.querySelector("header .project-links")
  )
    return;
  const art = new URL("plates/feature-1-448.webp", document.currentScript.src)
    .href;
  if (!local) {
    try {
      const res = await fetch("/alerts/status", {
        cache: "no-store",
        redirect: "error",
      });
      if (!res.ok || (await res.json()).enabled !== true) return;
    } catch {
      return;
    }
  }
  const dialog = document.createElement("dialog");
  dialog.className = "sg-mail";
  dialog.setAttribute("aria-labelledby", "alert-heading");
  dialog.innerHTML = `
 <button class="sg-close" aria-label="Close breach alerts">×</button>
 <div class="sg-envelope"><img alt="" src="${art}" width="448" height="448"></div>
 <div class="sg-subscribe">
 <p class="sg-kicker">SafeSG · Free email alerts</p>
 <h2 id="alert-heading">Stay ahead of data breaches in Singapore</h2>
 <p>When SafeSG publishes a newly disclosed breach, we’ll email you who was affected, what happened and where to check the source.</p>
 <form action="/alerts/subscribe" method="post">
 <label for="alert-email">Email address</label>
 <input id="alert-email" name="email" required type="email" maxlength="254" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="you@example.com" aria-describedby="alert-consent">
 <input type="hidden" name="source"><input type="hidden" name="consent" value="alerts-v1"><div hidden><input name="website" tabindex="-1" autocomplete="off"></div>
 <button type="submit">Send me breach alerts</button>
 <p id="alert-consent">Confirm by email to start. Unsubscribe anytime. This is separate from SafeSG Quarterly.</p>
 </form>
 <div class="sg-feedback" tabindex="-1" role="status"></div>
 <details><summary>How we use your email</summary><p>01 Digital uses Cloudflare to manage the list and Resend to send alerts. We use your address for this service only. Contact <a href="mailto:hello@01-digital.com">hello@01-digital.com</a> about your data.</p></details>
 </div>`;
  const form = dialog.querySelector("form"),
    feedback = dialog.querySelector(".sg-feedback"),
    submit = form.querySelector("button");
  let pending = false;
  dialog.querySelector(".sg-close").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    if (!pending) {
      form.reset();
      feedback.textContent = "";
      form.hidden = false;
      dialog.querySelector("details").open = false;
    }
  });
  window.addEventListener("hashchange", () => {
    if (dialog.open) dialog.close();
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (pending) return;
    pending = true;
    submit.disabled = true;
    feedback.textContent = "Requesting confirmation…";
    try {
      if (!local) {
        const r = await fetch(form.action, {
          method: "POST",
          body: new URLSearchParams(new FormData(form)),
          headers: { Accept: "application/json" },
          redirect: "error",
          signal: AbortSignal.timeout(12000),
        });
        if (!r.ok || (await r.json()).status !== "received") throw Error();
        if (!form.elements.website.value)
          document.dispatchEvent(new Event("alerts-received"));
      }
      form.reset();
      form.hidden = true;
      feedback.textContent = local
        ? "Preview only. No address was saved or email sent. Subscribers would now check their inbox to confirm."
        : "Check your inbox. Use the link within 24 hours to confirm your address. If you already subscribe, you’re all set.";
    } catch {
      feedback.textContent =
        "We couldn’t confirm your request. Check your address and try again in a few minutes.";
    } finally {
      pending = false;
      submit.disabled = false;
      if (dialog.open) feedback.focus();
      else form.reset();
    }
  };
  const bell =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21q2 2 4 0M12 2v1"/></svg>';
  function button(text, style) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sg-alert " + style;
    b.innerHTML = bell + "<span>" + text + "</span>";
    b.setAttribute("aria-haspopup", "dialog");
    b.onclick = () => {
      form.elements.source.value =
        style === "sg-nav-alert"
          ? "Header"
          : style === "sg-recent-alert"
            ? "Recent disclosures"
            : "Footer";
      dialog.showModal();
      dialog.scrollTop = 0;
    };
    return b;
  }
  document.body.append(dialog);
  const nav = button("Alerts", "sg-nav-alert");
  nav.setAttribute("aria-label", "Alerts by email for new Singapore breaches");
  document.querySelector("header .project-links").append(nav);
  const footer = document.querySelector("footer");
  if (footer) {
    const strip = document.createElement("aside");
    strip.className = "sg-mail-strip";
    strip.setAttribute("aria-label", "Free breach alerts");
    strip.innerHTML =
      "<div><strong>Get Singapore breach alerts</strong><p>Receive an email when we publish a newly disclosed breach.</p></div>";
    strip.append(button("Get free alerts", "sg-signup-alert"));
    footer.before(strip);
  }
  window.sgEnrol = (main) => {
    const head = main.querySelector(".recent-head");
    if (head && !head.querySelector(".sg-alert"))
      head.append(button("Get alerts", "sg-recent-alert"));
  };
  const main = document.querySelector("main");
  if (main) window.sgEnrol(main);
})();
