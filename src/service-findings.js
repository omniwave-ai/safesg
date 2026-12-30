export const effects = ["Records unavailable", "Service interrupted", "No interruption reported", "Extent unclear"];
export const recoveries = ["Fully restored", "Partially restored", "Lasting loss", "Recovery unconfirmed"];
export function currentService(r, reader, d) {
  if (!d || !reader?.evidence || reader.evidence !== d.evidence) return false;
  const line = (s, limit) => typeof s === "string" && s.trim().length > 0 && s.length <= limit && !/[<>\r\n]/.test(s);
  return effects.includes(d.outcome) && recoveries.includes(d.recoveryStatus)
    && (d.recoveryStatus === "Recovery unconfirmed" ? d.recoveryScope === "" : line(d.recoveryScope, 70))
    && [d.effect,d.recovery].every(t => line(t,350))
    && [d.source,d.recoverySource,...(d.support ? [d.support] : [])].every(url => r.sources.some(s => s.url === url));
}
