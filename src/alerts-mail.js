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
export function mailFor(row, sender) {
  const welcome = row.item === "welcome";
  const stories = welcome ? JSON.parse(row.summary) : [];
  const stop = origin + "/alerts/unsubscribe?token=" + row.stop_token;
  const title = welcome ? "You’re subscribed." : row.headline;
  const copy = welcome
    ? "We’ll email you when a new Singapore data breach is added to the register."
    : row.summary?.trim() === title.trim()
      ? ""
      : row.summary || "";
  const url = welcome ? origin + "/" : origin + "/incidents/" + row.item;
  const action = welcome ? "Browse all incidents" : "Read the incident";
  const label = welcome
    ? "Latest disclosures"
    : "Disclosed " + prettyDate(row.disclosed);
  const notice = welcome
    ? ""
    : "Receiving this alert doesn’t mean your data was affected.";
  const text = [
    welcome ? "" : label,
    title,
    copy,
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
    "Unsubscribe from breach alerts\n" + stop,
    "Published by 01 Digital",
  ]
    .filter(Boolean)
    .join("\n\n");
  const section = `<p style="font:bold 15px/21px Arial,sans-serif;color:#144e89;margin:0 0 8px">${label}</p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHTML(title)}</title></head>
<body style="background:#fdfcf8;margin:0;color:#102443;font:16px/1.5 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fdfcf8"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;text-align:left;color:#102443;font:16px/1.5 Arial,sans-serif"><tr><td style="padding:24px 22px">
<table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="border-bottom:2px solid #102443;margin-bottom:24px"><tr>
<td width="28" style="padding-bottom:15px"><img width="28" height="28" style="display:block" alt="" src="${origin}/apple-touch-icon.png"></td>
<td style="padding:0 0 15px 7px;color:#102443;font:bold 25px/28px Arial,sans-serif;letter-spacing:-1px">SafeSG</td></tr></table>
${welcome ? "" : section}
<h1 style="font:normal 32px/1.15 Georgia,serif;letter-spacing:-.7px;margin:0 0 12px">${escapeHTML(title)}</h1>
${copy ? `<p style="margin:0 0 22px">${escapeHTML(copy)}</p>` : ""}
${welcome ? section : ""}
${stories
  .map(
    (r) => `<div style="border-top:1px solid #ced5de;padding:12px 0">
<div style="color:#485e75;font:14px/20px Arial,sans-serif;margin-bottom:4px">${prettyDate(r.disclosed)}</div>
<a href="${origin}/incidents/${r.id}" style="color:#102443;font:bold 16px/22px Arial,sans-serif;text-decoration:none">${escapeHTML(r.title)}</a></div>`,
  )
  .join("")}
<p style="margin:10px 0 22px"><a style="display:inline-block;padding:11px 17px;background:#102443;color:white;border-radius:4px;text-decoration:none;font-weight:bold" href="${url}">${action} →</a></p>
<div style="border-top:1px solid #ced5de;color:#485e75;font:14px/21px Arial,sans-serif;padding-top:14px">${notice ? `<p style="margin:0 0 12px">${notice}</p>` : ""}Published by 01 Digital &nbsp;·&nbsp; <a style="color:#134f94" href="${stop}">Unsubscribe</a></div>
</td></tr></table></td></tr></table></body></html>`;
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
