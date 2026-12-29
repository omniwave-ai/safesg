import {
  analysis,
  analysisFeature,
  seriesDescription,
} from "../src/analysis.js";
import { esc, format } from "../src/model.js";

export async function buildAnalysis(write, metadata, header, footer, icons) {
  const paths = new Set();
  const page = (key, content) => {
    const base = key === "analysis" ? "" : "../";
    write(
      key + ".html",
      `<!doctype html><html lang="en-SG"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${metadata(key)}${icons}<link rel="stylesheet" href="${base}style.css"></head>
<body data-view="analysis">${header}<main class="wrap"><article class="pattern-story">${content}</article></main>${footer}</body></html>`,
    );
  };
  for (const story of analysis) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(story.slug) || paths.has(story.slug))
      throw Error("Invalid or duplicate analysis slug " + story.slug);
    paths.add(story.slug);
    const { default: body } = await import("./analysis/" + story.slug + ".mjs");
    page(
      "analysis/" + story.slug,
      `<div class="story-date"><a href="../analysis.html">SafeSG Analysis</a> · <time datetime="${story.date}">${format(story.date)}</time></div>
<h1>${esc(story.title)}</h1><p class="lead">${esc(story.summary)}</p>${body}
<p><a href="../analysis.html">All analysis</a> · <a href="../patterns.html">Explore Singapore patterns</a></p>`,
    );
  }
  page(
    "analysis",
    `<h1>SafeSG Analysis</h1><p class="lead">${seriesDescription}</p>
${analysis.map(analysisFeature).join("")}
<aside class="quarterly-invite"><span>Every three months, SafeSG Quarterly investigates one question about how breaches affect people in Singapore.</span><a href="quarterly.html">Read SafeSG Quarterly →</a></aside>`,
  );
}
