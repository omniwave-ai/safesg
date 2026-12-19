import { listingDate, format, esc } from "./model.js";

// This is a relationship between a service and a provider. It does not
// identify an attack. Use only named, cited providers, never search aliases.
export function supplierLinks(records) {
  return records
    .flatMap((r) =>
      (r.profile?.facts?.suppliers || [])
        .filter(
          ({ provider, source }) =>
            provider &&
            !/unnamed|unknown|undisclosed|unspecified/i.test(provider) &&
            source &&
            r.sources.some((s) => s.url === source),
        )
        .map(({ provider, service, source }) => ({
          provider,
          service,
          source,
          id: r.id,
          organisation: r.organisation,
          status: r.status,
          listed: listingDate(r),
        })),
    )
    .sort(
      (a, b) => b.listed.localeCompare(a.listed) || a.id.localeCompare(b.id),
    );
}

export function relatedNotices(r, records) {
  const names = new Set(supplierLinks([r]).map((row) => row.provider));
  if (!names.size) return "";
  const links = supplierLinks(records);
  return [...names]
    .map((name) => {
      const others = new Map();
      for (const row of links) {
        if (row.id !== r.id && row.provider === name) others.set(row.id, row);
      }
      if (!others.size) return "";
      return `<section class="supplier-notices"><h2>Other notices involving ${esc(name)}</h2>
    <p class="note">These organisations use the same provider. Their reports may describe different events.</p>
    ${[...others.values()].map((row) => `<p><a href="#${row.id}">${esc(row.organisation)} →</a> · ${esc(row.status)} · Listed ${format(row.listed)}</p>`).join("")}</section>`;
    })
    .join("");
}
