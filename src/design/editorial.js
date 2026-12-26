(() => {
  const sector = {
    guide: "Security services",
    notices: "Telecommunications",
    about: "Community",
    contribute: "Professional services",
    newsroom: "Media",
    research: "Education",
  };
  const block = (className, ...children) => {
    const el = document.createElement("div");
    el.className = className;
    el.append(...children.filter(Boolean));
    return el;
  };
  const art = (name) => {
    const picture = window.sgArt?.(name);
    if (!picture) return null;
    const illustration = block("ed-art", picture);
    illustration.setAttribute("aria-hidden", "true");
    return illustration;
  };
  function quarterly(main) {
    const issue = main.querySelector("#january"),
      signup = main.querySelector("#signup");
    if (!issue || !signup || issue.querySelector(".ed-cover")) return;
    const title = main.querySelector("h1"),
      heading = issue.querySelector("#preview-title");
    const identifier = issue.querySelector(".edition-line");
    const introduction = main.querySelector(".opening");
    const free = main.querySelector(":scope > .edition-line");
    if (!title || !heading || !introduction || !identifier || !free) return;
    const masthead = block("ed-publication");
    masthead.innerHTML = "SafeSG <em>Quarterly</em>";
    identifier.textContent = "January 2027 preview";
    const prompt = document.createElement("p");
    prompt.textContent =
      "One breach affected eight people. Another affected more than 95,000. Which would worry you more if your name were on the list?";
    title.textContent = heading.textContent;
    heading.replaceWith(title);
    title.id = heading.id;
    const cover = block(
      "ed-cover",
      block(
        "ed-story",
        block("ed-titleline", masthead, identifier),
        title,
        prompt,
      ),
      art("Quarterly"),
    );
    issue.prepend(cover);
    const invitation = document.createElement("h2");
    invitation.textContent = "Get SafeSG Quarterly";
    free.textContent = "Issue 01 starts in January 2027";
    const row = block(
      "ed-signup",
      block("ed-invite", invitation, introduction, free),
      signup,
    );
    issue.after(row);
  }
  window.sgEditorial = (main, view) => {
    if (view === "quarterly") return quarterly(main);
    if (!Object.hasOwn(sector, view) || main.querySelector(".ed-lead")) return;
    const h = main.querySelector("h1");
    if (!h) return;
    const page = h.parentElement;
    const finder = main.querySelector("#evidence-finder");
    if (finder) finder.placeholder = "Organisation, service or ID";
    const copy = block("ed-copy"),
      lead = block("ed-lead", copy, art(sector[view]));
    h.before(lead);
    const following = h.nextElementSibling;
    copy.append(h);
    if (following?.matches("p,.resource-links,.notice-search"))
      copy.append(following);
    if (view === "research") {
      const downloads = page.querySelector(".resource-links");
      if (downloads) copy.append(downloads);
      const mailing = page.querySelector(".quarterly-invite");
      if (mailing) page.append(mailing);
    }
    if (view === "about") {
      const resources = page.querySelector(".resource-links");
      const mailing = resources?.nextElementSibling;
      if (
        mailing?.matches("p") &&
        mailing.querySelector('a[href*="quarterly"]')
      )
        page.append(mailing);
    }
    page.classList.add("ed-reader");
    page.closest("article")?.classList.add("ed-wide");
  };
})();
