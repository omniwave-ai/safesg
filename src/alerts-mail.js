export const origin = "https://breaches.01-digital.com";
const escapeHTML = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export function mailFor(row, sender) {
  const confirm = row.item === "confirm";
  const url = confirm
    ? origin + "/alerts/confirm?token=" + row.confirm_token
    : origin + "/incidents/" + row.item;
  const stop = origin + "/alerts/unsubscribe?token=" + row.stop_token;
  const label = confirm
    ? "Confirm your email"
    : "Singapore breach alert · Disclosed " + row.disclosed;
  const title = confirm ? "Get Singapore data breach alerts" : row.headline;
  const description = confirm
    ? "Confirm your address to receive an email when SafeSG publishes a newly disclosed breach in Singapore. This link expires in 24 hours."
    : row.summary ||
      "Read the incident record for the reported impact, source material and any updates.";
  const button = confirm ? "Review and confirm" : "Read the incident";
  const note = confirm
    ? "If you didn’t request this, ignore this email. You won’t receive alerts without confirmation."
    : "You confirmed your address for SafeSG breach alerts. This notice does not mean your information was affected.";
  const text = [
    label,
    title,
    description,
    button + "\n" + url,
    note,
    ...(confirm ? [] : ["Unsubscribe\n" + stop]),
    "SafeSG · 01 Digital\n" + origin,
  ].join("\n\n");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SafeSG · ${escapeHTML(title)}</title>
  <body style="background:#fdfcf8;margin:0;color:#102443;font:16px/1.55 Arial,sans-serif">
  <div style="max-width:550px;padding:28px 22px;margin:auto">
  <div style="font:bold 22px Arial,sans-serif;border-bottom:2px solid #102443;padding-bottom:18px"><span style="color:#be351c">S</span> SafeSG</div>
  <p style="font-size:14px;color:#134f94;margin:28px 0 8px">${escapeHTML(label)}</p>
  <h1 style="font:normal 33px/1.14 Georgia,serif;letter-spacing:-0.7px;margin:0 0 20px">${escapeHTML(title)}</h1>
  <p>${escapeHTML(description)}</p>
  <p style="margin:26px 0"><a href="${url}" style="display:inline-block;background:#102443;color:#fff;padding:12px 18px;border-radius:4px;text-decoration:none">${button} →</a></p>
  <div style="border-top:1px solid #ccd3dc;font-size:14px;color:#405574">
  <p>${note}</p>${confirm ? "" : '<p><a style="color:#134f94" href="' + stop + '">Unsubscribe from breach alerts</a></p>'}
  <p>SafeSG · 01 Digital</p></div></div></body></html>`;
  return {
    from: "SafeSG <" + sender + ">",
    to: [row.email],
    subject: confirm
      ? "Confirm your SafeSG breach alerts"
      : "SafeSG · " + title,
    text,
    html,
    ...(confirm
      ? {}
      : {
          headers: {
            "List-Unsubscribe": "<" + stop + ">",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        }),
  };
}

export function screen(message, action = "", token = "") {
  const button = action === "confirm" ? "Confirm breach alerts" : "Unsubscribe";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SafeSG breach alerts</title>
 <style>body{background:#fdfcf8;color:#102443;max-width:36rem;margin:4rem auto;padding:0 1.25rem;font:1rem/1.6 system-ui,sans-serif}h1{font:normal 2.5rem/1.15 Georgia,serif}a{color:#134f94}button{background:#102443;border:0;border-radius:4px;color:white;padding:.85rem 1.2rem;font:inherit;cursor:pointer}</style>
 <main><a href="/">SafeSG</a><h1>Singapore data breach alerts</h1><p>${escapeHTML(message)}</p>
 ${action ? '<form method="post" action="/alerts/' + action + '"><input type="hidden" name="token" value="' + escapeHTML(token) + '"><button type="submit">' + button + "</button></form>" : ""}</main></html>`;
}
