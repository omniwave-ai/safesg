// The register supplies an incident category. It cannot be converted to a score.
export function harmLabel(record) {
  const level = record.profile.severity;
  return !level || level === "Unassessed" ? "Insufficient information" : level;
}
