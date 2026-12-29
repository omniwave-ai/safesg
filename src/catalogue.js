import { overviewScope } from "./geography.js";
import { providerNames } from "./model.js";
// The initial search index includes every record, independent of the displayed batch.
export function timelineRow(r) {
  const {
    id,
    organisation,
    related,
    sector,
    title,
    summary,
    status,
    category,
    information,
    impact,
    disclosed,
    occurred,
    discovered,
    notified,
    regulatory,
    updates,
  } = r;
  const { people, qualifier } = r.profile.scale;
  // Keep only the local comparison measures needed before the full record loads.
  const local =
    overviewScope(impact?.scope) === "Across markets"
      ? r.figures
          ?.filter((f) => f.scope === "Singapore-specific")
          .map(({ value, unit, qualifier, scope }) => ({
            value,
            unit,
            qualifier,
            scope,
          }))
      : null;
  return {
    id,
    organisation,
    related,
    sector,
    title,
    summary,
    status,
    category,
    information,
    impact,
    disclosed,
    occurred,
    discovered,
    notified,
    regulatory: regulatory && {
      published: regulatory.published,
      notified_pdpc: regulatory.notified_pdpc,
      outcome: regulatory.outcome,
      publication_url: regulatory.publication_url,
    },
    updates,
    ...(local?.length ? { figures: local } : {}),
    ...(providerNames(r).length ? { providers: providerNames(r) } : {}),
    sourceCount: r.sources.length,
    profile: { scale: { people, qualifier } },
    geography: { population_scope: r.geography.population_scope },
    assessment: { attributes: r.assessment.attributes },
  };
}

import { editorial } from "./newsroom.js";

export function catalogue(payload) {
  const { release, checksums } = payload;
  const byId = new Map(payload.records.map((r) => [r.id, r]));
  const details = new Map();
  const base = payload.base || "";
  let full = payload.compact ? null : payload.records;
  let publications = payload.archive;

  async function read(path, signal, hash) {
    const res = await fetch(path, {
      signal,
      redirect: "error",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) throw Error("Unavailable resource");
    const bytes = await res.arrayBuffer();
    if (hash && globalThis.crypto?.subtle) {
      const digest = new Uint8Array(
        await crypto.subtle.digest("SHA-256", bytes),
      );
      if (
        Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") !==
        hash
      )
        throw Error("Unexpected release bytes");
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function complete(signal) {
    if (full) return full;
    const data = await read(
      base + "incidents.json",
      signal,
      checksums["incidents.json"],
    );
    if (
      data.release?.version !== release.version ||
      data.records?.length !== byId.size ||
      new Set(data.records.map((r) => r.id)).size !== byId.size ||
      data.records.some((r) => !byId.has(r.id))
    )
      throw Error("Inconsistent release");
    full = data.records;
    return full;
  }
  async function record(id, signal) {
    if (full) return full.find((r) => r.id === id);
    if (details.has(id)) return details.get(id);
    const data = await read("api/v1/incidents/" + id + ".json", signal);
    // A tab may still show an earlier edition after an update.
    if (data.edition !== release.version)
      return (await complete(signal)).find((r) => r.id === id);
    if (
      data.record?.id !== id ||
      !Array.isArray(data.record.sources) ||
      !data.record.profile
    )
      throw Error("Unexpected record");
    details.set(id, data.record);
    return data.record;
  }
  async function archive(signal) {
    if (!publications) {
      const loaded = await read(
        base + "publications.json",
        signal,
        checksums["publications.json"],
      );
      if (!Array.isArray(loaded)) throw Error("Unexpected publications");
      publications = loaded;
    }
    return publications;
  }
  async function context(signal) {
    if (payload.notes || !payload.notesHash) return;
    const [supplement, articles] = await Promise.all([
      read("incident-context.json", signal, payload.notesHash),
      payload.articlesHash
        ? read("ui/articles-" + payload.articlesHash + ".json", signal, payload.articlesHash)
        : null,
    ]);
    if (supplement.edition !== release.version || !supplement.notes)
      throw Error("Unexpected incident notes");
    if (payload.articlesHash) {
      if (!articles || payload.records.some(r => !articles[r.id]?.reader))
        throw Error("Incomplete incident articles");
      for (const row of payload.records) {
        const { reader, lead, advice } = articles[row.id];
        Object.assign(editorial(row), { reader, lead, advice });
      }
    }
    payload.notes = supplement.notes;
  }
  return { byId, record, complete, archive, base, context };
}
