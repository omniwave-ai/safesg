import { esc, format } from "./model.js";

// Only list articles ready for the site. Each slug matches a body in scripts/analysis.
export const analysis = [
  {
    slug: "singapore-breaches-november-2026",
    date: "2026-12-29",
    title: "Did Singapore see more breaches in November?",
    summary:
      "We found 12 Singapore-linked incidents that became public in November, up from two in July. Only one of those 12 has a known start date.",
  },
].sort((a, b) => b.date.localeCompare(a.date));

export const seriesDescription =
  "We check claims in the news against Singapore’s breach records and explain what the numbers mean.";

export function analysisFeature(story) {
  const href = "analysis/" + story.slug + ".html";
  return `<section class="analysis-feature">
  <div class="story-date"><time datetime="${story.date}">${format(story.date)}</time></div>
  <h2><a href="${href}">${esc(story.title)}</a></h2>
  <p>${esc(story.summary)}</p>
  <a href="${href}">Read the analysis →</a>
  </section>`;
}
