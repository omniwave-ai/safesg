import { issueFeature } from "./pathways.js";

// Shared by the hosted timeline and its pre-rendered starter. Keep links
// out of the portable edition, which has no local collection pages.
export function homeReading() {
  return `<div class="sg-reading-foot"><a href="/read">Full incident list →</a></div>${issueFeature()}`;
}

export function readerIntro(count, through) {
  return `<div class="sg-reader-intro">
    <h1>Singapore data breaches</h1>
    <p>${count} incidents through ${through}, newest first. Dates show the first public report or, when that date is unknown, the PDPC publication.</p>
    <nav class="index-tools" aria-label="Browse incidents"><a href="/">Search the timeline →</a><a href="/collections">Browse collections →</a></nav>
    <h2>Incident register</h2>
  </div>`;
}
