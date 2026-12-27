export const origin = "https://breaches.01-digital.com";
const escapeHTML = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const prettyDate = (d) =>
  new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
export const mailSectors =
  "Retail|Technology|Education|Professional services|Community|Finance|Food services|Healthcare|Travel|Telecommunications|Recruitment|Engineering|Housing|Construction|Public services|Automotive|Security services|Media".split(
    "|",
  );
export function mailCTA(url, label, caption) {
  const href = escapeHTML(url);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 18px;border-collapse:separate"><tr>
<td bgcolor="#102443" style="background:#102443;border-radius:6px 0 0 6px"><a href="${href}" style="display:block;color:#ffffff;padding:14px 15px;text-decoration:none;font:bold 17px/22px Arial,sans-serif">${escapeHTML(label)}<br><span style="font:normal 14px/21px Arial,sans-serif;color:#d6e5f5">${escapeHTML(caption)}</span></a></td>
<td width="60" align="center" bgcolor="#b32c1b" style="background:#b32c1b;border-radius:0 6px 6px 0"><a href="${href}" aria-label="${escapeHTML(label)}" tabindex="-1" style="display:block;color:white;font:normal 30px/38px Arial,sans-serif;padding:15px 0;text-decoration:none">→</a></td>
</tr></table>`;
}

// Snapshot the source and review invitation with the queued alert, so a retry
// is independent of subsequent register edits. Earlier rows contain plain text.
function paragraphs(text) {
  return text
    .split(
      /\n+|(?<=[!?])\s+|(?<!\b(?:Mr|Ms|Dr|Mrs|Ltd|Co|Inc|Prof)\.)(?<=\.)\s+(?=[A-Z])/,
    )
    .map((p) => p.trim())
    .filter(Boolean);
}
function sourceFor(sources) {
  if (!Array.isArray(sources)) return null;
  const valid = sources.filter(
    (s) =>
      typeof s?.publisher === "string" &&
      s.publisher.trim() &&
      typeof s.url === "string" &&
      s.url.startsWith("https://") &&
      URL.canParse(s.url) &&
      !new URL(s.url).username &&
      !new URL(s.url).password,
  );
  const s = valid.find((s) => s.role === "Organisation notice") || valid[0];
  return s ? { label: s.publisher.trim(), url: s.url } : null;
}
export function mailFrame(title, art, stop, body, list = "breach alerts") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHTML(title)}</title></head>
<body style="background:#fdfcf8;margin:0;color:#102443;font:16px/1.5 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fdfcf8"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;text-align:left;color:#102443;font:16px/1.5 Arial,sans-serif"><tr><td style="padding:10px 20px 24px">
<table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="border-bottom:2px solid #102443;margin-bottom:21px"><tr>
<td width="28" style="padding:14px 0"><img width="28" height="28" style="display:block" alt="" src="${origin}/apple-touch-icon.png"></td>
<td style="padding:14px 0 14px 7px;color:#102443;font:bold 25px/28px Arial,sans-serif;letter-spacing:-1px">SafeSG</td>
${art ? `<td width="84" align="right"><img alt="" src="${origin}/mail/${art}.png" width="84" height="84" style="display:block"></td>` : ""}
</tr></table>
${body}
<div style="margin-top:24px;border-top:1px solid #bdcbd8;padding-top:16px;color:#445970;font:14px/21px Arial,sans-serif">
<p style="margin:0 0 5px"><strong style="color:#102443">SafeSG</strong> is an open-source project by <a style="color:#134f94" href="https://01-digital.com/">01 Digital</a>.</p>
<a style="display:inline-block;padding:9px 0;color:#134f94" href="${origin}/methodology">How we check sources</a> &nbsp;·&nbsp; <a style="display:inline-block;padding:9px 0;color:#134f94" href="mailto:hello@01-digital.com?subject=SafeSG">Contact us</a>
<div style="margin-top:4px"><a style="display:inline-block;padding:10px 0;color:#445970" href="${stop}">Unsubscribe from ${list}</a></div>
</div>
</td></tr></table></td></tr></table></body></html>`;
}

export function incidentNotice(r) {
  const name =
    typeof r.organisation === "string"
      ? r.organisation.replace(/\s+/g, " ").trim()
      : "";
  let title =
    name &&
    ![name, ...(r.related || [])].some(
      (alias) =>
        typeof alias === "string" &&
        alias.length > 1 &&
        r.title.toLowerCase().includes(alias.toLowerCase()),
    )
      ? name + " · " + r.title
      : r.title;
  const sector = mailSectors.includes(r.sector) ? r.sector : "";
  const source = sourceFor(r.sources);
  const day = r.disclosed.slice(0, 10);
  const summary = typeof r.summary === "string" ? r.summary.trim() : "";
  let copy = summary === r.title.trim() ? [] : paragraphs(summary);
  let question =
    r.impact === null
      ? "Have you found a public source that says how many people were affected?"
      : "Does the source support our summary? Share a public source if we missed a detail.";
  if (
    r.id === "SG-0057" &&
    day === "2026-12-24" &&
    r.discovered === "2026-12-22" &&
    r.impact?.value === 1100000 &&
    source?.label === "NHG Health and Synapxe" &&
    summary.includes("codes for chronic diseases") &&
    summary.includes("did not access patient medical records")
  ) {
    title = "NHG Health breach affects about 1.1 million people";
    copy = [
      "NHG Health detected unauthorised access to its customer service system on 22 December.",
      "The information accessed included names, contact details, NRIC numbers, ages and administrative codes for chronic diseases.",
      "NHG Health and Synapxe said the intruder did not access patient medical records, credit card details or banking information. Those were held in separate systems.",
    ];
    source.label = "Joint statement by " + source.label;
    question =
      "How should we classify chronic disease codes when the medical records themselves weren’t accessed?";
  }
  return {
    id: r.id,
    day,
    title,
    summary: JSON.stringify({ template: 2, copy, source, sector, question }),
  };
}
function details(row) {
  if (row.summary?.startsWith('{"template":2,')) return JSON.parse(row.summary);
  return {
    copy:
      row.summary?.trim() === row.headline.trim()
        ? []
        : paragraphs(row.summary || ""),
    question: "Have a correction? Share a public source for this record.",
  };
}

export function mailFor(row, sender) {
  const welcome = row.item === "welcome";
  const stories = welcome ? JSON.parse(row.summary) : [];
  const stop = origin + "/alerts/unsubscribe?token=" + row.stop_token;
  const title = welcome ? "You’re subscribed." : row.headline;
  const { copy, source, sector, question } = welcome
    ? {
        copy: [
          "We’ll email you when we add a new Singapore data breach to the register.",
        ],
      }
    : details(row);
  const art = welcome ? "envelope" : sector?.toLowerCase().replaceAll(" ", "-");
  const url = welcome ? origin + "/" : origin + "/incidents/" + row.item;
  const action = welcome ? "Browse all incidents" : "Read the incident";
  const caption = welcome
    ? "Search by date or organisation"
    : "Timeline and sources";
  const label = welcome
    ? "Latest disclosures"
    : "Disclosed " + prettyDate(row.disclosed) + (sector ? " · " + sector : "");
  const notice = welcome
    ? ""
    : "Receiving this alert doesn’t mean your data was affected.";
  const invite = welcome ? "Help build SafeSG" : "Help us review this case";
  const links = welcome
    ? [
        ["Review the research", "/research"],
        ["Build with the API", "/api"],
        ["Contribute a source", "/contribute"],
      ]
    : [["Share a finding", "/#contribute?id=" + row.item]];
  const text = [
    welcome ? "" : label,
    title,
    ...copy,
    source ? source.label + "\n" + source.url : "",
    welcome ? label : "",
    ...stories.map(
      (r) =>
        prettyDate(r.disclosed) +
        "\n" +
        r.title +
        "\n" +
        origin +
        "/incidents/" +
        r.id,
    ),
    action + "\n" + url,
    notice,
    invite,
    question,
    ...links.map(([name, path]) => name + "\n" + origin + path),
    "SafeSG is an open-source project by 01 Digital.",
    "How we check sources\n" + origin + "/methodology",
    "Contact us at hello@01-digital.com",
    "Unsubscribe from breach alerts\n" + stop,
  ]
    .filter(Boolean)
    .join("\n\n");
  const section = `<p style="font:bold 14px/21px Arial,sans-serif;color:#144e89;margin:0 0 8px">${escapeHTML(label)}</p>`;
  const html = mailFrame(
    title,
    art,
    stop,
    `${welcome ? "" : section}
<h1 style="font:normal 30px/1.16 Georgia,serif;letter-spacing:-.65px;text-wrap:balance;margin:0 0 18px">${escapeHTML(title)}</h1>
${copy.map((p) => `<p style="font:16px/25px Arial,sans-serif;text-wrap:pretty;margin:0 0 15px">${escapeHTML(p)}</p>`).join("")}
${source ? `<p style="margin:0 0 20px;color:#485e75;font:14px/21px Arial,sans-serif">Source &nbsp;<a style="color:#134f94" href="${escapeHTML(source.url)}">${escapeHTML(source.label)}</a></p>` : ""}
${welcome ? section : ""}
${stories
  .map(
    (r) => `<div style="border-top:1px solid #ced5de;padding:12px 0">
<div style="color:#485e75;font:14px/20px Arial,sans-serif;margin-bottom:4px">${prettyDate(r.disclosed)}</div>
<a href="${origin}/incidents/${r.id}" style="color:#102443;font:bold 16px/22px Arial,sans-serif;text-decoration:none">${escapeHTML(r.title)}</a></div>`,
  )
  .join("")}
${mailCTA(url, action, caption)}
${notice ? `<p style="margin:0 0 18px;font:14px/21px Arial,sans-serif;color:#485e75">${notice}</p>` : ""}
<table role="presentation" cellspacing="0" cellpadding="0" width="100%"><tr><td bgcolor="#edf3f8" style="background:#edf3f8;padding:16px 18px;color:#102443;font:15px/22px Arial,sans-serif">
<strong style="font:bold 17px/23px Arial,sans-serif">${invite}</strong>
${question ? `<p style="margin:7px 0 4px">${escapeHTML(question)}</p>` : ""}
${links.map(([name, path], i) => `<div style="${i ? "border-top:1px solid #ccd7e2" : ""}"><a style="display:block;padding:10px 0;color:#134f94;font:bold 15px/23px Arial,sans-serif;text-decoration:none" href="${origin + path}">${name} &nbsp;→</a></div>`).join("")}
</td></tr></table>`,
  );
  return {
    from: "SafeSG <" + sender + ">",
    to: [row.email],
    subject: welcome ? "Welcome to SafeSG breach alerts" : title,
    text,
    html,
    headers: {
      "List-Unsubscribe": "<" + stop + ">",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

export function screen(message, action = "", token = "") {
  const button = action === "confirm" ? "Confirm breach alerts" : "Unsubscribe";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SafeSG breach alerts</title>
 <style>body{background:#fdfcf8;color:#102443;max-width:36rem;margin:4rem auto;padding:0 1.25rem;font:1rem/1.6 system-ui,sans-serif}h1{font:normal 2.5rem/1.15 Georgia,serif}a{color:#134f94}button{background:#102443;border:0;border-radius:4px;color:white;padding:.85rem 1.2rem;font:inherit;cursor:pointer}</style>
 <main><a href="/">SafeSG</a><h1>Singapore data breach alerts</h1><p>${escapeHTML(message)}</p>
 ${action ? '<form method="post" action="/alerts/' + action + '"><input type="hidden" name="token" value="' + escapeHTML(token) + '"><button type="submit">' + button + "</button></form>" : ""}</main></html>`;
}
