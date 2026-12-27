// Editorial preview only. Quarterly has a separate subscriber list.
import { preview } from "./newsletter.mjs";
import { mailFrame, mailCTA, origin } from "../src/alerts-mail.js";
import { esc } from "../src/model.js";

export function quarterlyPreviewEmail() {
  const cases = [
    [
      "8",
      "Greatearth",
      "A worksite poster showed eight crane operators’ photos, names, NRIC and phone numbers.",
    ],
    [
      "95,364",
      "Bee Cheng Hiang",
      "Customers who opened a marketing email could see the email addresses of other people in their batch.",
    ],
  ];
  return mailFrame(
    preview.title,
    "envelope",
    "#preview-only",
    `
<p style="margin:0 0 10px;color:#144e89;font:bold 14px/21px Arial,sans-serif">Quarterly &nbsp;·&nbsp; January 2027 preview</p>
<h1 style="font:normal 32px/1.14 Georgia,serif;text-wrap:balance;margin:0 0 16px">${esc(preview.title)}</h1>
<p style="margin:0 0 18px">Which of these two notices would worry you more if your name were on the list?</p>
${cases.map(([n, company, copy]) => `<div style="border-top:1px solid #ccd7e2;padding:15px 0"><strong style="font:normal 29px/36px Georgia,serif;color:#a2311a">${n} people</strong><br><b>${company}</b><p style="margin:5px 0 0">${copy}</p></div>`).join("")}
${mailCTA(preview.link, "Compare the two cases", "Read the incident records and their sources")}
<p style="margin:20px 0 6px"><b>How would you measure harm?</b></p>
<p style="margin:0">Help us decide how to classify the details a breach exposes. <a style="color:#134f94" href="${origin}/research">Review the open questions →</a></p>`,
    "SafeSG Quarterly",
  );
}
