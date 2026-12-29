import { upcoming } from "../src/issue.js";
import { origin } from "../src/pages.js";
import { esc } from "../src/model.js";

// Only public announcements and published issues belong here. The editorial
// working directory, recipient list and research drafts never enter the build.
export const preview = {
  title: upcoming.title,
  description:
    "A poster at a worksite exposed the details of eight people. A marketing email revealed the email addresses of 95,364 customers. In January we’ll look at what a headcount tells you about your own exposure.",
  date: "Tue, 22 Dec 2026 07:00:00 GMT",
  id: "urn:safesg:quarterly:2027-01:preview",
  link: origin + "quarterly#january",
};
export function quarterlyRSS() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>SafeSG Quarterly</title><link>${origin}quarterly</link>
<description>One investigation into Singapore data breaches every three months.</description>
<language>en-SG</language><atom:link href="${origin}quarterly.xml" rel="self" type="application/rss+xml" />
<item><title>January preview · ${esc(preview.title)}</title><link>${preview.link}</link>
<description>${esc(preview.description)}</description><guid isPermaLink="false">${preview.id}</guid><pubDate>${preview.date}</pubDate></item>
</channel></rss>\n`;
}

export function quarterlyHTML({ metadata, header, footer }) {
  return `<!doctype html><html lang="en-SG"><head><meta charset="utf-8"><meta name="referrer" content="same-origin"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="alternate" type="application/rss+xml" title="SafeSG Quarterly" href="${origin}quarterly.xml">
${metadata}<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/quarterly.css">
<script src="/quarterly.js" defer></script></head>
<body>${header}
<main class="wrap quarterly">
<div class="edition-line">Free newsletter <span>·</span> Starts January 2027</div>
<h1>SafeSG Quarterly</h1>
<p class="opening">Every three months, we answer one question about data breaches in Singapore. Read the evidence and find out what you can do.</p>
<form id="signup" action="/quarterly/subscribe" method="post">
<label for="reader-email">Email address</label>
<div class="address"><input id="reader-email" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254" required placeholder="you@example.com" aria-describedby="email-use"><button type="submit">Subscribe free</button></div>
<div class="extra-field" inert aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
<input type="hidden" name="consent" value="quarterly-v1">
<p id="email-use">Only for SafeSG Quarterly. Unsubscribe at any time. <a href="#privacy">Privacy</a></p>
<div role="status" tabindex="-1" id="signup-status"></div>
<noscript><p id="received">Request received. We’ll ask you to confirm your address before sending an issue.</p>
<p id="invalid">Enter a valid email address and try again.</p>
<p id="retry">We couldn’t save your request. Please try again in a few minutes.</p></noscript>
</form>
<section id="january" aria-labelledby="preview-title">
<div class="edition-line">Issue 01 <span>·</span> ${esc(upcoming.date)}</div>
<h2 id="preview-title">${esc(preview.title)}</h2>
<div class="cases">
<a href="/incidents/SG-3139"><strong>8 <span>people</span></strong><span>Crane operators’ photos, names, NRIC and phone numbers appeared on a worksite poster.</span><b>Greatearth →</b></a>
<a href="/incidents/SG-1018"><strong>95,364 <span>people</span></strong><span>A marketing email showed customers the email addresses of other recipients in their batch.</span><b>Bee Cheng Hiang →</b></a>
</div>
<p>In January, we’ll look at whether the number of people affected tells you much about your own risk. We’ll show you which details to look for in the next breach notice you receive.</p>
<aside class="quarterly-question"><h3>What would you measure beyond headcount?</h3>
<p>How would you compare the risks of a photo on a public poster and an email address in someone’s inbox?</p>
<a href="/impact">Compare potential harm across incidents →</a>
<a href="/research">Review our research questions →</a></aside>
</section>
<div class="reading-options"><p>Every issue will be free to read here. You can also <a href="/quarterly.xml">follow Quarterly by RSS</a>.</p>
<div class="quarterly-actions"><a href="/contribute">Contribute to SafeSG →</a><button type="button" id="share" hidden>Copy signup link</button></div><div id="share-status" role="status"></div></div>
<details id="privacy"><summary>How we use your email</summary>
<p>01 Digital runs SafeSG. We store your email address and the date and version of your request privately on Cloudflare. We use them only to manage your subscription and deliver SafeSG Quarterly. They never appear in our public data or sales lists.</p>
<p>We’ll ask you to confirm your address before the first issue. We remove unconfirmed requests after 90 days. To withdraw a request or ask about your details, email <a href="mailto:hello@01-digital.com?subject=SafeSG%20Quarterly%20unsubscribe">hello@01-digital.com</a> from the same address. Each issue will have an unsubscribe link.</p>
</details>
</main>${footer}</body></html>`;
}
