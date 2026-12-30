// Reuse the reviewed uncertainty, including limits on otherwise complete ratings.
// Cues order work only. Never drop a lead or use a keyword as a finding.
export function focus(packet, reader, task = {}) {
  if (!packet.evidence || packet.evidence !== reader?.evidence)
    return { priority: 0, questions: [], refresh: true };
  const cues = new Set(task.checks || []);
  const questions = packet.groups.flatMap(({ group, gap, references }) => {
    const item = reader.groups[group];
    const question = item?.missing || item?.limit;
    if (!question) return [];
    const matches = gap ? cues.has(gap) ||
      (gap === "disruption" && cues.has("exposure")) :
      cues.has("details") || cues.has("exposure");
    return [{ group, question, references, matches }];
  });
  questions.sort((a,b) => Number(b.matches) - Number(a.matches));
  const priority = cues.has("correction") || cues.has("source changed") ? 0 :
    questions.some(q => q.matches) ? 1 : 2;
  return { priority, questions };
}
