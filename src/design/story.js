(() => {
  const make = (className) => {
    const node = document.createElement("div");
    node.className = className;
    return node;
  };
  // This lookup only supplies art on organisation pages, which omit sector.
  const sectors = SECTOR_LOOKUP;
  function illustrate(cover, sector) {
    if (!sector || !window.sgArt) return;
    const picture = window.sgArt(sector);
    if (!picture) return;
    const frame = make("story-plate");
    frame.setAttribute("aria-hidden", "true");
    frame.append(picture);
    cover.append(frame);
  }
  function organisation(main) {
    const title = main.querySelector(".organisation-title");
    if (!title || title.closest(".org-cover")) return;
    const root = title.parentElement;
    const id = root
      .querySelector(".org-history .k")
      ?.textContent.match(/SG-\d+/)?.[0];
    const heading = make("org-cover"),
      text = make("org-intro");
    title.before(heading);
    while (heading.nextElementSibling?.matches("h1, p"))
      text.append(heading.nextElementSibling);
    heading.append(text);
    illustrate(heading, sectors[id]);
    root.querySelectorAll('a[href^="#case-"]').forEach(a=>a.onclick=e=>{
      const dest=document.getElementById(a.hash.slice(1));
      if(!dest)return;
      e.preventDefault();
      dest.tabIndex=-1;
      dest.focus({preventScroll:true});
      dest.scrollIntoView({block:"start"});
    });
  }
  // Keep the reading order of the original nodes in sync with the visible layout.
  // Never copy, recompute or separate a count from its scope and citation.
  const compact = matchMedia("(max-width:870px)");
  function placeFacts(root) {
    const split = root.querySelector(".story-split");
    const facts = split?.querySelector(".ip-card");
    const intro = root.querySelector(".story-intro");
    const notes = split?.querySelector(".case-notes");
    if (!facts || !intro || !notes) return;
    const active = document.activeElement;
    const early = root.querySelector(".story-population");
    if (compact.matches) {
      // Keep the assessment and its scope together before the full account.
      notes.before(facts);
      const market = facts.querySelector(":scope > .market-summary");
      const heading = market?.previousElementSibling;
      if (market && heading?.matches("h2") && !early) {
        const block = document.createElement("section");
        block.className = "story-population";
        block.append(heading, market);
        intro.append(block);
      }
    } else {
      if (early) {
        facts.prepend(...early.children);
        early.remove();
      }
      split.append(facts);
    }
    if (root.contains(active) && document.activeElement !== active)
      active.focus({ preventScroll: true });
  }
  compact.addEventListener("change", () => {
    const current = document.querySelector("article.detail");
    if (current) placeFacts(current);
  });
  // Only condense a single, confirmed amount with the same qualifier and
  // unit in the title. Keep market breakdowns and uncertain figures intact.
  function condenseHeadline(root, intro, market) {
    const heading = market?.previousElementSibling;
    const scope = market?.querySelector(".scope-label");
    const figure = market?.querySelector("strong");
    const cite = market?.querySelector(".cite");
    const estimate = root.querySelector(".reader-harm") && heading?.textContent === "Who may be affected" &&
      figure?.textContent.match(/^About ([\d,]+) people may be affected$/);
    const repeatedEstimate = estimate && intro.querySelector("h1").textContent.includes("may affect "+estimate[1]+" people");
    if (
      !scope || !figure || !cite ||
      market.children.length !== 2 ||
      (!repeatedEstimate && heading?.textContent !== "Who was affected")
    ) return;
    const normalize = (text) => text.toLowerCase().replaceAll(",", "")
      .replace(/\b(\d+)(?:\.(\d{1,6}))? million\b/g,
        (_, whole, fraction = "") => whole + fraction.padEnd(6, "0"));
    const headline = normalize(intro.querySelector("h1").textContent);
    const amount = normalize(figure.textContent);
    if (!repeatedEstimate && !(" " + headline + " ").includes(" " + amount + " ")) return;
    // The source number and geographic limit stay with the headline.
    // The cited numeric presentation remains available in the record notes.
    const notes = root.querySelector(".research-detail > summary");
    if (!notes) return;
    const line = make("headline-scope");
    line.append("Scope · ", scope.textContent, " ", cite.cloneNode(true));
    intro.append(line);
    notes.after(heading, market);
  }
  // Authored headings already describe the story. Keep the generic heading
  // only for accounts structured as paragraphs, not a run of subsections.
  function storyHeadings(notes) {
    const generic = notes.querySelector(":scope > h2:first-child");
    if (!generic?.nextElementSibling?.matches("h3")) return;
    const shared = generic.querySelector(".cite");
    for (const subject of notes.querySelectorAll(":scope > h3")) {
      const heading = document.createElement("h2");
      heading.append(...subject.childNodes);
      if (shared) {
        const link = shared.cloneNode(true);
        link.setAttribute("aria-label", link.getAttribute("aria-label")
          .replace("How events unfolded", heading.textContent));
        heading.append(" ", link);
      }
      subject.replaceWith(heading);
    }
    generic.remove();
  }
  function incident(main) {
    const cover = main.querySelector(".case-cover");
    if (!cover || cover.querySelector(".story-intro")) return;
    const root = cover.parentElement;
    const sector = [...root.querySelectorAll(".research-detail dt")]
      .find((el) => el.textContent.trim() === "Sector")
      ?.nextElementSibling?.textContent.trim();
    const title = make("story-intro");
    cover.querySelector(".case-art")?.remove();
    title.append(...cover.children);
    cover.append(title);
    const recordId = root.querySelector(".record-id")?.textContent.trim();
    illustrate(cover, recordId === "SG-3225" ? "Love, Bonito" : sector);
    const downloads = root.querySelector(":scope > .downloads");
    const share = root.querySelector("#record-citation");
    if (downloads && share) share.append(downloads);
    const notes = root.querySelector(".case-notes");
    const facts = root.querySelector(".ip-card");
    if (!notes || !facts) return;
    storyHeadings(notes);
    const split = make("story-split"),
      copy = make("story-copy");
    notes.before(split);
    copy.append(notes);
    // Leave the evidence anchors, tools and the partial-rating notes intact.
    for (const item of root.querySelectorAll(
      ":scope > :is(.notice-information,.reader,.notice-evidence,.supplier-notices)",
    ))
      copy.append(item);
    split.append(copy, facts);
    // Lead with the Singapore subgroup only when the saved figures describe
    // the same people and the local count is explicitly included in the total.
    const market = facts.querySelector(".market-summary");
    condenseHeadline(root, title, market);
    if (
      recordId === "SG-3225" &&
      market?.children.length === 2 &&
      market.lastElementChild.textContent.includes("people in Singapore") &&
      market.firstElementChild.textContent.includes("customers across markets")
    ) {
      market.prepend(market.lastElementChild);
    }
    for (const el of facts.querySelectorAll(".market-summary strong")) {
      if (el.children.length) continue;
      const match = el.textContent.match(
        /^((?:(?:about|over|at least|more than|fewer than|up to|nearly|around|approximately) )?)([\d,]+)(\s+.+)$/i,
      );
      if (!match) continue;
      const amount = document.createElement("span");
      amount.className = "story-amount";
      amount.textContent = match[2];
      el.replaceChildren(match[1], amount, match[3]);
    }
    placeFacts(root);
  }
  window.sgStory = (main, view) => {
    if (view === "incident") incident(main);
    else if (view === "organisation") organisation(main);
  };
})();
