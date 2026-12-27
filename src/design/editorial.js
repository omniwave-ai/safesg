(() => {
  const sector = {
    guide: "Security services",
    notices: "Telecommunications",
    about: "Community",
    contribute: "Professional services",
    newsroom: "Media",
    research: "Education",
    api: "Technology",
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
    if (!issue || !signup || main.querySelector(".ed-cover")) return;
    const title = main.querySelector("h1"),
      heading = issue.querySelector("#preview-title");
    const identifier = issue.querySelector(".edition-line");
    const introduction = main.querySelector(".opening");
    const free = main.querySelector(":scope > .edition-line");
    if (!title || !heading || !introduction || !identifier || !free) return;
    // One signup before the story. The publishing template owns all issue copy.
    const offer = block("ed-offer", free, title, introduction, signup);
    const cover = block("ed-cover", offer, art("Quarterly"));
    main.prepend(cover);
    if (location.hash === "#signup") signup.scrollIntoView({ block: "start" });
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
    }
    page.classList.add("ed-reader");
    page.closest("article")?.classList.add("ed-wide");
  };
})();
