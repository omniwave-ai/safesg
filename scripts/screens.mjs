import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage();
  p.on("pageerror", (e) => console.log("ERR", e.message));
  p.setDefaultTimeout(2500);
  for (let [hash, name, width] of [
    ["#organisations?id=SG-0026", "organisation-history", 1150],
    ["#organisations?group=repeat", "organisations", 1150],
    ["#worklists?task=geography", "worklists", 1150],
    ["#releases", "editions", 1150],
    ["#api", "api-guide", 1150],
    ["#data", "explorer", 1360],
    ["#data?view=fields", "explorer-guide", 1180],
    ["#data", "explorer-mobile", 390],
    ["#register?days=365", "timeline-year", 1360],
    ["#notices", "notices", 980],
    ["#SG-0001", "parking-mobile", 390],
    ["#SG-0004", "reader", 980],
    ["#register?sort=updated", "latest", 1300],
    ["#impact", "impact", 1290],
    ["#register?days=0&q=lovebonito", "love-bonito", 1280],
    ["#SG-3225", "love-scope", 980],
    ["#SG-0021", "moneysmart", 980],
    ["#SG-0026", "love-notice", 980],
    ["#SG-5203", "scope-fortytwo", 980],
    ["#impact", "impact-mobile", 390],
    ["#SG-3122", "scope", 980],
    ["", "desktop", 1360],
    ["#patterns", "patterns", 1360],
    ["#patterns?days=28", "patterns-mobile", 390],
    ["#register", "mobile", 390],
    ["#SG-5144", "assessment", 980],
    ["#SG-0031", "milestones", 980],
    ["#SG-2031", "figures", 980],
    ["#sources", "health", 980],
    ["#SG-0004", "evidence", 980],
    ["#contribute", "contribute", 980],
    ["#SG-0006", "atlas", 980],
    ["#archive", "archive", 1320],
    ["#archive?state=unlinked", "archive-mobile", 390],
    ["#register?days=0", "history", 1320],
    ["#register?mode=pdpc", "pdpc", 1320],
  ]) {
    await p.setViewportSize({ width, height: name === "impact" ? 1050 : 990 });
    await p.goto(pathToFileURL("dist/offline.html").href + hash);
    await p.waitForTimeout(500);
    console.log(
      name,
      await p.evaluate(() => [
        document.body.scrollWidth,
        document.querySelectorAll(".item").length,
        document.querySelector("#count")?.textContent,
      ]),
    );
    if (name === "impact") {
      await p.screenshot({ path: "../impact-full.png", fullPage: true });
      for (const [cls, output] of [
        ["ip-geo", "geography"],
        ["ip-pair", "exposure"],
        ["ip-links", "provider"],
        ["ip-proof", "coverage"],
      ])
        await p
          .locator("." + cls)
          .screenshot({ path: "../" + output + ".png" });
      await p.evaluate(() => scrollTo(0, 0));
    }
    if (name === "love-scope") await p.locator(".geo-evidence summary").click();
    if (name === "impact-mobile") {
      await p
        .locator(".ip-geo")
        .screenshot({ path: "../geography-mobile.png" });
      await p.evaluate(() => scrollTo(0, 0));
    }
    await p.screenshot({
      path: "../" + name + ".png",
      fullPage:
        name.startsWith("patterns") ||
        name === "impact-mobile" ||
        name === "scope" ||
        [
          "love-scope",
          "love-notice",
          "moneysmart",
          "scope-fortytwo",
          "assessment",
          "evidence",
          "atlas",
          "contribute",
          "milestones",
          "figures",
        ].includes(name),
    });
    if (name === "impact") {
      await p.locator('[data-key="m3-2"]').click();
      await p.screenshot({ path: "../impact-drill.png" });
    }
  }
} finally {
  await b.close();
}
