// Keep qualifications in the original reason unless a shorter explanation
// has been checked against the source for that particular revision.
const wording = {
  "SG-0049/2026-12-19.3/notified":
    "MyRepublic says it emailed affected mobile customers on 17 December, a day before its public statement.",
  "SG-2029/2026-12-16.9/disclosed":
    "YKGI disclosed the Chicha San Chen incident on SGX on 19 June 2024, six days earlier than we had recorded.",
  "SG-2029/2026-12-16.9/impact":
    "The vendor counted 247,185 pieces of personal data. The number of people affected remains unknown.",
  "SG-5296/2026-12-19.3/summary":
    "The PDPC confirmed that someone took data from the server. The companies found no evidence that the stolen data included the employee records.",
};

export function revisionSummary(id, change) {
  return (
    wording[id + "/" + change.edition + "/" + change.field] || change.reason
  );
}

const priority = [
  "disclosed",
  "status",
  "impact",
  "notified",
  "summary",
  "figures",
  "occurred",
  "discovered",
  "regulatory",
  "information",
  "geography",
];

export function leadRevision(changes) {
  const sourced = changes.filter(
    (c) => c.reason && c.source?.startsWith("https://"),
  );
  for (const field of priority) {
    const change = sourced.find((c) => c.field === field);
    if (change) return change;
  }
  return sourced[0];
}
