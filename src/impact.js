// One deterministic method for the public build, offline audit and private collector.
// Each band represents the reported population. It says nothing about residency.
export const bands = [
  ["Individual", 1, "1"],
  ["Small", 2, "2–99"],
  ["Moderate", 100, "100–499"],
  ["Large", 500, "500–9,999"],
  ["Very large", 10000, "10,000–99,999"],
  ["Major", 100000, "100k–999,999"],
  ["Mass", 1000000, "1 million+"],
  ["Unknown", null, "Unclassified"],
];
export const levels = ["Low", "Moderate", "High", "Very high", "Unassessed"];
export const categories = {
  "Identity documents": ["Identity documents"],
  Finance: ["Bank details", "Financial data"],
  Health: ["Health context"],
  "Account access": ["Password data", "Account information"],
  "Contact & identity": [
    "Names",
    "Contact details",
    "Email addresses",
    "Dates of birth",
    "Addresses",
  ],
  "Work & education": ["Employment", "Education"],
  "Travel & location": ["Location data", "Travel", "Vehicle data"],
  "Personal activity": [
    "Membership details",
    "Orders and bookings",
    "Images and video",
  ],
};
export const exposures = [
  "Publicly disclosed",
  "Offered for sale",
  "Copied or taken",
  "Access or sharing",
  "Possible exposure",
  "Loss of access",
  "Alteration",
  "Unknown",
];
export const personUnits = new Set([
  "people",
  "applicants",
  "blood donors",
  "borrower",
  "complainant",
  "customer",
  "customers",
  "diners",
  "drivers",
  "employees",
  "guests",
  "jobseekers",
  "members",
  "owners",
  "participants",
  "passengers",
  "patients",
  "players",
  "sellers",
  "Singapore customers",
  "staff",
  "students",
  "subscribers",
  "tutors",
  "volunteers",
]);
export function bandFor(n) {
  if (!Number.isSafeInteger(n) || n <= 0) return "Unknown";
  return bands.findLast(([, minimum]) => minimum !== null && n >= minimum)[0];
}
function scaleFor(r, facts, exposure) {
  const n = r.impact;
  if (facts.people)
    return {
      band: bandFor(facts.people.value),
      basis: facts.people.label,
      people: facts.people.value,
      qualifier: "exact",
      source: facts.people.source,
    };
  let reason;
  if (!n)
    reason = r.figures?.length ? "Separate groups only" : "No total reported";
  else if (
    n.unit.endsWith(" at risk") ||
    n.qualifier.startsWith("possibly") ||
    n.qualifier === "up to"
  )
    reason = "Possible number or upper bound";
  else if (!personUnits.has(n.unit)) reason = "No distinct people count";
  else if (
    exposure === "Possible exposure" ||
    exposure === "Unknown" ||
    r.status === "Reported"
  )
    reason = "Extent unconfirmed";
  else if (!["exact", "about"].includes(n.qualifier) && n.value < 1000000)
    reason = "Lower bound only";
  if (reason)
    return {
      band: "Unknown",
      basis: reason,
      people: null,
      qualifier: null,
      source: r.citations.impact || null,
    };
  return {
    band: bandFor(n.value),
    basis: "Reported population",
    people: n.value,
    qualifier: n.qualifier,
    source: r.citations.impact,
  };
}
export function exposureFor(r, facts) {
  const a = r.assessment.attributes;
  if (facts.distribution) return facts.distribution;
  if (a.includes("Confidentiality")) return "Access or sharing";
  if (a.includes("Possession")) return "Possible exposure";
  if (a.includes("Availability")) return "Loss of access";
  if (a.includes("Integrity")) return "Alteration";
  return "Unknown";
}
function risk(r, exposure, groups, facts) {
  const fields = new Set(r.information);
  const rating = (severity, reason, possible) => ({
    severity,
    reason,
    possible,
  });
  const unknown = (reason) => rating("Unassessed", reason, null);
  if (exposure === "Loss of access")
    return unknown(
      "Loss of use is documented. A privacy harm rating needs separate evidence of exposure.",
    );
  if (exposure === "Alteration")
    return unknown(
      "The record describes changes to data. Disclosure is unresolved.",
    );
  if (
    exposure === "Possible exposure" ||
    exposure === "Unknown" ||
    r.status !== "Confirmed"
  )
    return unknown(
      "The record does not establish access to the personal data with enough certainty.",
    );
  if (!groups.length)
    return unknown("The data types are missing or too broad to assess.");
  if (facts.uncertain)
    return unknown("The particular fields accessed remain uncertain.");
  const distributed = exposures.slice(0, 3).includes(exposure);
  const identified =
    fields.has("Names") ||
    fields.has("Identity documents") ||
    fields.has("Email addresses") ||
    fields.has("Contact details");
  const markers = [
    "Identity documents",
    "Bank details",
    "Financial data",
    "Health context",
    "Password data",
  ].filter((x) => fields.has(x));
  const high = markers.length > 0;
  // Payroll and banking fields can describe the same financial exposure.
  const sensitiveTypes = new Set(
    markers.map((m) => (m === "Bank details" ? "Financial data" : m)),
  );
  const describe = (xs) =>
    new Intl.ListFormat("en-GB").format(xs.map((x) => x.toLowerCase()));
  const linked =
    "The reported fields include " +
    describe(markers) +
    ", which could be linked to individuals.";
  const possible = fields.has("Health context")
    ? "Disclosure of private health information"
    : fields.has("Password data")
      ? "Account misuse if credentials can be used"
      : fields.has("Bank details") || fields.has("Financial data")
        ? "Financial impersonation or targeted scams"
        : fields.has("Identity documents")
          ? "Identity misuse"
          : groups.includes("Travel & location")
            ? "Inference of movements or routines"
            : fields.has("Images and video")
              ? "Loss of personal privacy"
              : fields.has("Names") && fields.size === 1
                ? "Unwanted identification"
                : "Unwanted contact or targeted impersonation";
  if (
    high &&
    identified &&
    distributed &&
    (sensitiveTypes.size >= 2 ||
      (fields.has("Health context") && fields.has("Names")))
  )
    return rating(
      "Very high",
      linked +
        " Copying or wider distribution increases the risk. Some fields may concern only a subset.",
      possible,
    );
  if (high && identified) return rating("High", linked, possible);
  if (
    high ||
    fields.has("Images and video") ||
    groups.includes("Travel & location") ||
    identified ||
    fields.has("Account information")
  ) {
    if (
      fields.size === 1 &&
      !distributed &&
      facts.limited &&
      ["Names", "Email addresses", "Contact details"].includes(r.information[0])
    )
      return rating(
        "Low",
        "The recorded disclosure was limited to " +
          describe(r.information) +
          " within a defined audience.",
        possible,
      );
    return rating(
      "Moderate",
      "The reported fields include " +
        describe(r.information) +
        ". They may identify someone or reveal personal activity.",
      possible,
    );
  }
  return unknown(
    "The evidence does not establish how easily the information identifies someone.",
  );
}
export function derive(r, facts = {}) {
  const exposure = exposureFor(r, facts);
  const groups = Object.keys(categories).filter((name) =>
    categories[name].some((field) => r.information.includes(field)),
  );
  const scale = scaleFor(r, facts, exposure);
  const source = r.assessment.source;
  const evidence = r.sources.find((s) => s.url === source);
  const confidence =
    exposure === "Unknown"
      ? "Undetermined"
      : exposure === "Possible exposure" || r.status === "Reported"
        ? "Possible"
        : [
              "PDPC",
              "Ministry of Health",
              "Ministry of Education",
              "Singapore Police Force",
              "MDDI",
              "CSA",
              "Health Sciences Authority",
              "Ministry of Defence",
            ].includes(evidence?.publisher) ||
            [
              "Organisation notice",
              "Authority statement",
              "Official finding",
              "Issuer filing",
              "Provider update",
            ].includes(evidence?.role)
          ? "Direct source"
          : "Attributed report";
  return {
    method: "SafeSG 1.0",
    review: "Pending independent review",
    facts,
    scale,
    groups,
    exposure,
    confidence,
    source,
    information_source: r.information.length
      ? facts.information_source || source
      : null,
    ...risk(r, exposure, groups, facts),
  };
}
