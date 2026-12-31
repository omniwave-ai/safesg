import { activeGuidance, singaporeDay } from "./advisories.js";
import { changes } from "./developments.js";
import { esc, format, shift, searchRecords } from "./model.js";
import { highlights, recentDays } from "./reading.js";

// Dates are publication dates in Singapore. Editing a record never renews it.
export function recentEvents(records, today, guidance = activeGuidance(today)) {
  const start = shift(today, 1 - recentDays);
  const events = new Map();
  function add(key, stamp, type, title, id, source, until) {
    const day = stamp?.slice(0, 10);
    if (!day || day < start || day > today || events.has(key)) return;
    events.set(key, { day, stamp, type, title, id, source, until });
  }
  for (const { record, text } of highlights(records, today))
    add("report:" + record.id, record.disclosed, "Report", text, record.id);
  for (const r of records) {
    const updates = changes(r);
    const decision = r.regulatory;
    if (decision && decision.published !== r.disclosed?.slice(0, 10)) {
      const ruling = updates.find((u) => u.decision);
      add(
        "pdpc:" + decision.publication_url,
        decision.published,
        "PDPC",
        ruling?.title || r.organisation + " · " + decision.outcome,
        r.id,
      );
    }
    for (const u of updates) {
      if (!u.decision)
        add(u.source + ":" + u.date, u.date, "Update", u.title, r.id);
    }
  }
  for (const c of guidance) {
    if (
      !c.reviewed ||
      !c.until ||
      !/^https:\/\//.test(c.source) ||
      c.reviewed > today ||
      c.until < today
    )
      continue;
    // A separate safety instruction takes precedence over a same-day listing.
    if (c.incident && c.published >= start && c.published <= today) {
      for (const [key, e] of events)
        if (e.id === c.incident && e.day === c.published) events.delete(key);
    }
    add(
      "advice:" + c.source,
      c.published,
      c.preliminary ? "Preliminary" : "Advisory",
      c.audience + " · " + c.headline,
      c.incident,
      c.source,
      c.until,
    );
  }
  const priority = { Advisory: 0, Report: 1, Update: 2, PDPC: 3, Preliminary: 4 };
  return [...events.values()].sort(
    (a, b) =>
      b.stamp.localeCompare(a.stamp) ||
      priority[a.type] - priority[b.type] ||
      (a.id || a.source).localeCompare(b.id || b.source),
  );
}

export function discoveryPosition(rows, today) {
  const first = shift(today, 1 - recentDays);
  const count = rows.filter(
    (r) => (r.disclosed || r.regulatory?.published)?.slice(0, 10) >= first,
  ).length;
  return Math.max(3, count);
}

export function tickerMarkup(items, hosted, starter = false) {
  if (!items.length) return "";
  const cards = items.map(({ day, type, title, id, source }, i) => {
    const href = id ? (hosted ? "/incidents/" : "#") + id : source;
    return `<a data-day="${esc(day)}" href="${esc(href)}"${i ? ' aria-hidden="true" tabindex="-1"' : ""}><b>${format(day, false)} · ${esc(type)}</b> <span>${esc(title)} →</span></a>`;
  });
  return `<div class="ticker-slides" aria-live="off">${cards.join("")}</div>${items.length < 2 ? "" : `<div class="ticker-controls"${starter ? " inert" : ""}><small>1 / ${items.length}</small><button type="button" aria-label="Previous event">‹</button><button type="button" aria-label="Pause rotation">Ⅱ</button><button type="button" aria-label="Next event">›</button></div>`}`;
}

// The controller belongs to one mounted timeline. Dispose it on a route change.
export function bindTicker(node, records, release, offline) {
  const events = new AbortController();
  const options = { signal: events.signal };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let day = offline
    ? release.updates_through || release.through
    : singaporeDay();
  let edition = release.version,
    fetching = false,
    remote;
  let index = 0,
    timer,
    visible = false,
    paused = motion.matches,
    hover = false,
    filtered = false;
  let cards, buttons;
  const render = () => {
    clearTimeout(timer);
    node.hidden = filtered || !cards.length;
    if (!cards.length) return;
    const stop = paused || hover || !visible || document.hidden || node.hidden;
    cards.forEach((card, i) => {
      card.setAttribute("aria-hidden", String(i !== index));
      card.tabIndex = i === index ? 0 : -1;
    });
    if (!buttons.length) return;
    node.querySelector("small").textContent = `${index + 1} / ${cards.length}`;
    buttons[1].setAttribute(
      "aria-label",
      paused ? "Play rotation" : "Pause rotation",
    );
    buttons[1].textContent = paused ? "▶" : "Ⅱ";
    cards[0].parentElement.setAttribute("aria-live", paused ? "polite" : "off");
    if (!stop)
      timer = setTimeout(() => {
        index = (index + 1) % cards.length;
        render();
      }, 8000);
  };
  function bind() {
    cards = [...node.querySelectorAll("a")];
    buttons = [...node.querySelectorAll("button")];
    buttons.forEach(
      (button, i) =>
        (button.onclick = () => {
          if (i === 1) {
            paused = !paused;
            hover = false;
          } else {
            index = (index + i - 1 + cards.length) % cards.length;
            paused = true;
          }
          render();
        }),
    );
    index = 0;
    render();
  }
  bind();
  node.addEventListener(
    "mouseenter",
    () => {
      hover = true;
      render();
    },
    options,
  );
  node.addEventListener(
    "mouseleave",
    () => {
      hover = false;
      render();
    },
    options,
  );
  node.addEventListener(
    "focusin",
    (e) => {
      if (e.target === buttons[1] && !e.target.matches(":focus-visible"))
        return;
      paused = true;
      render();
    },
    options,
  );
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    render();
  });
  observer.observe(node);
  motion.addEventListener(
    "change",
    () => {
      if (motion.matches) paused = true;
      render();
    },
    options,
  );

  function replace() {
    const items = remote
      ? remote.filter(
          (e) =>
            e.day >= shift(day, 1 - recentDays) &&
            e.day <= day &&
            (!e.until || e.until >= day),
        )
      : recentEvents(records, day);
    node.innerHTML = tickerMarkup(items, !offline);
    bind();
  }
  async function refresh() {
    if (offline || document.hidden) return;
    if (day !== singaporeDay()) {
      day = singaporeDay();
      replace();
    }
    // The existing minute status poll tells open tabs when a new edition ships.
    if (
      fetching ||
      !window.safeSGEdition ||
      edition === window.safeSGEdition ||
      node.contains(document.activeElement)
    )
      return;
    fetching = true;
    try {
      const res = await fetch("/recent-events.json", {
        cache: "no-store",
        signal: events.signal,
      });
      if (!res.ok) return;
      const data = await res.json();
      if (
        data.edition !== window.safeSGEdition ||
        !Array.isArray(data.items) ||
        !data.items.every((e) =>
          e.id ? /^SG-\d+$/.test(e.id) : /^https:\/\//.test(e.source),
        ) ||
        node.contains(document.activeElement)
      )
        return;
      remote = data.items;
      edition = data.edition;
      replace();
    } catch {
      /* Keep the dated snapshot and retry on the next poll. */
    } finally {
      fetching = false;
    }
  }
  document.addEventListener(
    "visibilitychange",
    () => {
      render();
      refresh();
    },
    options,
  );
  window.addEventListener("pageshow", refresh, options);
  window.addEventListener("safesg-edition", refresh, options);
  // Expire at Singapore midnight, even when no new edition has shipped.
  let midnight;
  function schedule() {
    midnight = setTimeout(
      () => {
        refresh();
        schedule();
      },
      Date.parse(shift(singaporeDay(), 1) + "T00:00:00+08:00") -
        Date.now() +
        10,
    );
  }
  if (!offline) schedule();
  const interval = offline ? null : setInterval(refresh, 60000);
  refresh();
  return {
    filter(value) {
      filtered = value;
      render();
    },
    dispose() {
      events.abort();
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(midnight);
      clearInterval(interval);
    },
  };
}

export function bindFollowups(news, records, query) {
  const field = news.querySelector(".follow-search");
  if (!field) return;
  const entries = [...news.querySelectorAll(".dispatch")];
  const years = [...news.querySelectorAll(".older-news")];
  function search() {
    const term = field.value.trim();
    const ids = new Set(records.filter(searchRecords(term)).map((r) => r.id));
    let total = 0;
    for (const row of entries) {
      row.hidden =
        !ids.has(row.dataset.id) &&
        !row.textContent.toLowerCase().includes(term.toLowerCase());
      if (!row.hidden) total++;
    }
    for (const group of years) {
      const count = group.querySelectorAll(".dispatch:not([hidden])").length;
      group.hidden = !count;
      group.open = !!term;
      group.querySelector("summary").textContent =
        `${group.dataset.year} · ${count}${count === 1 ? " development" : " developments"}`;
    }
    news.querySelector(".follow-count").textContent = total
      ? `${total} follow-up${total === 1 ? "" : "s"} across all dates`
      : "No matching follow-ups. Try another name or clear the search.";
  }
  field.oninput = search;
  for (const tab of news.querySelectorAll("[data-feed]"))
    tab.onclick = () => {
      if (tab.getAttribute("aria-pressed") === "true") return;
      const active = tab.dataset.feed === "updates";
      if (active) {
        field.value = query.value;
        search();
      } else if (query.value !== field.value) {
        query.value = field.value;
        query.dispatchEvent(new Event("input"));
      }
      news.querySelector(".news-roll").hidden = !active;
      news.closest("main").classList.toggle("show-followups", active);
      for (const b of news.querySelectorAll("[data-feed]"))
        b.setAttribute("aria-pressed", String(b === tab));
    };
}
