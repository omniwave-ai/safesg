import { esc } from "../src/model.js";
import { origin } from "../src/pages.js";

// Keep the file targets available for local readers. Only rewrite links to
// actual pages in this build. Downloads, external links and scripts stay intact.
export function directLinks(html, path, known) {
  return html.replace(
    /<script\b[^>]*>[\s\S]*?<\/script>|<a\b[^>]*>/gi,
    (tag) => {
      if (!/^<a\b/i.test(tag) || /\sdownload\b/.test(tag)) return tag;
      return tag.replace(
        / href="([^"]*\.html(?:[?#][^"]*)?)"/,
        (attr, href) => {
          const url = new URL(href, origin + path);
          if (url.origin !== new URL(origin).origin) return attr;
          let to = url.pathname
            .replace(/\.html$/, "")
            .replace(/^\/index$/, "/");
          if (to === "/" && /^#[a-z]+$/.test(url.hash)) {
            const key = url.hash.slice(1);
            const target =
              { method: "methodology", archive: "read#archive", register: "" }[
                key
              ] ?? key;
            if (known.has(target.split("#")[0])) {
              to = "/" + target;
              url.hash = "";
            }
          }
          if (!known.has(to.slice(1).split("#")[0])) return attr;
          return (
            ' href="' +
            to +
            url.search +
            url.hash +
            '" data-file-href="' +
            href +
            '"'
          );
        },
      );
    },
  );
}

export function collectionHTML(page, metadata, nav, foot, icon) {
  const parent =
    page.path === "/collections"
      ? ""
      : '<a href="/collections">Collections</a><span aria-hidden="true">›</span>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${metadata}${icon}<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/collections.css"></head>
<body data-view="collections">${nav}
<nav class="sg-crumbs" aria-label="Breadcrumb"><a href="/">SafeSG</a><span aria-hidden="true">›</span>${parent}<span aria-current="page">${esc(page.label || page.title)}</span></nav>
<main class="wrap">${page.html}</main>${foot}</body></html>`;
}
