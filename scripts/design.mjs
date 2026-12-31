import { directLinks } from "./web-pages.mjs";
import fs from "node:fs";
import { transform } from "esbuild";
import { createHash } from "node:crypto";

// Only the current edition adopts the new reader interface. Leave archived HTML intact.
export async function design(dir, records) {
  const read = (name) => fs.readFileSync("src/design/" + name, "utf8");
  const publicKey = read("indexnow.txt").trim();
  fs.writeFileSync(dir + publicKey + ".txt", publicKey);
  const components = ["base", "home", "story", "impact", "editorial"];
  const raw = components.map((n) => read(n + ".js")).join("\n;\n");
  const styles = [...components, "discovery", "hub", "projects", "developments", "pathways", "reader"]
    .map((n) => read(n + ".css"))
    .join("\n");
  fs.writeFileSync(dir + "usage.html", read("usage.html"));
  const analytics = (
    await transform(read("analytics.js") + "\n;" + read("enrol.js"), {
      format: "iife",
      minify: true,
    })
  ).code;
  const consent = (
    await transform(read("analytics.css") + "\n" + read("enrol.css"), {
      loader: "css",
      minify: true,
    })
  ).code;
  const css = (await transform(styles, { loader: "css", minify: true })).code;
  const js = (
    await transform(raw, {
      format: "iife",
      minify: true,
      define: {
        SECTOR_LOOKUP: JSON.stringify(
          Object.fromEntries(records.map((r) => [r.id, r.sector])),
        ),
      },
    })
  ).code;
  const rev = createHash("sha256")
    .update(
      css +
        consent +
        analytics +
        js +
        fs
          .readdirSync("src/design/plates")
          .sort()
          .map((f) =>
            createHash("sha256")
              .update(fs.readFileSync("src/design/plates/" + f))
              .digest("hex"),
          )
          .join(""),
    )
    .digest("hex")
    .slice(0, 12);
  const folder = "ui/" + rev + "/";
  fs.mkdirSync(dir + folder, { recursive: true });
  fs.cpSync("src/design/plates", dir + folder + "plates", { recursive: true });
  fs.writeFileSync(dir + folder + "reader.css", css + consent);
  fs.writeFileSync(dir + folder + "reader.js", js + analytics);
  const known = new Set([...fs.readFileSync(dir + "sitemap.xml","utf8").matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname.slice(1)));
  for (const file of fs.readdirSync(dir+"organisations")) if (file.endsWith(".html")) known.add("organisations/"+file.slice(0,-5));
  for (const sub of [
    "analysis/", "sectors/", "topics/", "year/",
    "",
    "incidents/",
    "organisations/",
    "reports/",
    "methodology/",
  ]) {
    for (const file of fs
      .readdirSync(dir + sub)
      .filter((n) => n.endsWith(".html"))) {
      const path = dir + sub + file;
      let page = fs.readFileSync(path, "utf8");
      if (!page.includes("<header>")) continue;
      if (page.includes('class="collection-page"'))
        page = page.replaceAll("/__collection_plates__/", "/" + folder + "plates/");
      const url = (sub ? "../" : "") + folder;
      let assets =
        '<link rel="stylesheet" href="' +
        url +
        'reader.css"><script defer src="' +
        url +
        'reader.js"></script>';
      if (file === "offline.html") {
        const embedded = Object.fromEntries(
          fs
            .readdirSync(dir + folder + "plates")
            .map((f) => [
              f,
              "data:image/webp;base64," +
                fs
                  .readFileSync(dir + folder + "plates/" + f)
                  .toString("base64"),
            ]),
        );
        assets =
          "<style>" +
          css.replace(/plates\/[\w-]+\.webp/g, (s) => embedded[s.slice(7)]) +
          "</style>";
        page = page.replace(
          "</html>",
          () =>
            "<script>window.sgOfflineArt=" +
            JSON.stringify(embedded) +
            ";" +
            js +
            "</script></html>",
        );
      }
      if (sub === "methodology/") {
        assets = "<style>" + read("base.css") + "</style>";
        page = page
          .replace(
            '<main id="main">',
            '<nav class="sg-crumbs" aria-label="Breadcrumb"><a href="/">SafeSG</a> › <a href="/methodology">Methodology</a> › <span aria-current="page">Potential harm</span></nav><main id="main">',
          )
          .replace(
            '<a class="return" href="../methodology.html">← Methodology</a>',
            "",
          );
      }
      const anchor = page.includes("</head>") ? "</head>" : "<header>";
      page = page.replace(anchor, () => assets + anchor);
      if (file !== "offline.html")
        page = directLinks(page, sub + file.slice(0,-5), known);
      fs.writeFileSync(path, page);
    }
  }
}
