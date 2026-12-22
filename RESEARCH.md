# Research with SafeSG

SafeSG tracks selected data breaches affecting Singapore. Public reporting and regulatory decisions cover only part of what happens. Counts describe this register and cannot establish national incidence or the relative safety of an industry.

## Reproduce a count

[Download the research CSV](https://breaches.01-digital.com/research.csv) or [open the Excel workbook](https://breaches.01-digital.com/research.xlsx). Each row has one stable incident ID. Follow-up reports stay with that ID. Distinct retailers can have separate entries for the same supplier breach when their customer notices differ. Count listings separately from underlying attacks and avoid summing overlapping populations. The files at these links follow the current edition. Save the [research manifest](https://breaches.01-digital.com/research-manifest.json) with your copy and check that the edition matches.

The [Python example](https://breaches.01-digital.com/research.py) and [R example](https://breaches.01-digital.com/research.R) both count incidents with a documented public disclosure and those listed by PDPC publication. Each script downloads the original UTF-8 CSV for its saved edition, checks the exact bytes against a SHA-256 digest pinned in the script and verifies unique IDs. Python also checks the edition manifest. Save the script with your work so a new release cannot change the result.

```sh
python3 research.py
Rscript research.R
```

Run either command from your download folder with an internet connection. Python 3 uses the standard library. Base R uses the system’s `sha256sum`, `shasum` or Windows `certutil` utility. Retain the qualifier, unit and scope alongside every count. In the original edition CSV, these columns are `qualifier`, `unit` and `impact_scope`.

**Spreadsheet check.** The workbook includes all rows as literal text or numbers, with formulas on the Check sheet. Compare its edition and rows 3–5 with either script. The formulas count all rows even when filters hide some. For a fresh import, load `research.csv` as UTF-8 with a comma delimiter, quoted text and ISO dates as text. Create a pivot table with `listed_by` as rows and a count of `id` as values. Filter the first four characters of `listed` for a listing year. The two groups should cover the entire selection. Use a count of distinct `pdpc_source` URLs grouped by `pdpc_published` for principal regulator publications, since one publication can cover multiple incidents.

## Interpret a row

| Field | Use |
| --- | --- |
| `id`, `edition`, `edition_record` | Stable incident ID, snapshot and link to the record in that snapshot. Join files on ID within one edition. Check the merges list in the [API index](https://breaches.01-digital.com/api/v1/index.json) before comparing editions. |
| `through` | Editorial coverage cutoff in Singapore time. The compilation date can be later. |
| `listed`, `listed_by`, `listed_source` | Singapore calendar day of the earliest supported public disclosure, falling back to the principal PDPC publication when a public disclosure date is missing. |
| `occurred`, `discovered` | Incident start and detection. Missing dates stay blank. Restrict event-time studies to known dates and report the excluded count. |
| `notified`, `notified_pdpc` | First supported notification to affected people and separate notification to the regulator. |
| `disclosed`, `pdpc_published` | Public disclosure and publication of the regulatory outcome. Either date can be missing. Some disclosures include a time with the Singapore offset. |
| `reported_value`, `reported_unit`, `reported_qualifier`, `reported_scope`, `reported_source` | The headline measure, which may refer to sessions, records, accounts or a group at risk. Separate measures are in the frozen JSON and geography CSV. |
| `people`, `people_qualifier`, `population_group`, `population_scope`, `people_source` | A supported headcount, sometimes for a named subgroup. The v1 summary calls the headcount qualifier `qualifier`. A Singapore service can include people living overseas. |
| `scale_basis` | Explains a headcount or why it is missing. Blanks can reflect uncertainty, a bound, separate groups, a different unit or no reported total. Never substitute zero. |
| `status`, `exposure` | Reporting status and the type of exposure supported by the evidence. Loss of access alone does not establish that anyone read or stole the files. |

People and records may overlap across incidents. Do not sum headcounts as unique people. Treat a later report quoting the same decision as one underlying account. Verify claims against the linked sources and check the original publisher for corrections.

## Preserve an edition

1. Choose a version from [saved editions](https://breaches.01-digital.com/releases). For programmatic access, resolve each `path` in the [release index](https://breaches.01-digital.com/releases/index.json) against `https://breaches.01-digital.com/`. The paths in the [API index](https://breaches.01-digital.com/api/v1/index.json) instead resolve against the API index URL.
2. Fetch `manifest.json` from that edition directory. Compare its raw SHA-256 hex digest with the index entry’s `sha256`. Then check the original downloaded files against the manifest’s `sha256` map before opening or resaving them. A checksum detects a file mismatch. It cannot authenticate a publisher by itself.
3. In `incidents.json`, apply that edition’s `schema.json` to each object in `records`. Use `evidence.csv` for field-level citations and `geography.csv` for separate measures. The current research files have [their own checksums](https://breaches.01-digital.com/research-manifest.json) and leave the archived files unchanged.
4. Record the edition, cutoff, selection, date basis, exclusions and counting unit alongside your result. Preserve your original downloads. For a worked example see the [July–September 2026 brief](https://breaches.01-digital.com/reports/2026-q3) and its [edition-specific selection](https://breaches.01-digital.com/reports/2026-q3.csv).

## Relationship to VERIS

The [VERIS incident description](https://verisframework.org/incident-desc.html) guides four SafeSG assessment fields. This is a conceptual crosswalk. SafeSG has a local vocabulary and has not validated these records against the [VERIS schema](https://github.com/vz-risk/veris).

| Research CSV | Full JSON | VERIS concept and limit |
| --- | --- | --- |
| `actor` | `assessment.actor` | Actor category. Leave identity and motive unresolved when the evidence is silent. |
| `action` | `assessment.action` | Action category. One label can omit stages in a multi-step incident. |
| `asset` | `assessment.asset` | Affected asset. It can describe a system operated by a supplier. |
| `attributes` | `assessment.attributes` | [Affected attributes](https://verisframework.org/attributes.html). The CSV joins local values with a vertical bar. Distinguish loss of control, confirmed access, modification and loss of use. |

Use `assessment_source` to inspect the reasoning. Preserve `Unknown` and any unresolved scope. A missing classification cannot establish the absence of an actor or action. SafeSG’s population and privacy assessments are local interpretations.

## Credit

Cite SafeSG contributors, *Singapore data breach register*, the saved edition and its archived URL. Include `id` and `edition_record` for individual cases. State any transformations you made and link to [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The licence covers original data and documentation. Third-party content remains with its owners. [Original code](https://github.com/omniwave-ai/safesg) is MIT licensed.

## Trace a source over time

[Source history CSV](https://breaches.01-digital.com/source-history.csv) follows exact incident ID and URL pairs across all saved editions in release order. Filter by ID, then URL. The first snapshot is a baseline. Later events show additions, metadata edits, removals and restorations. A metadata change reflects what SafeSG records about the citation. It cannot establish what changed on an external website. The file is a living companion to the edition downloads. Save a copy alongside the edition you cite.

The publisher’s publication or update date and SafeSG’s compilation day are separate. “In SafeSG by” links to the earliest surviving edition with that URL on that record. Older material can predate the archive. A URL on two records has two histories. The checks column lists all recorded editorial access days in Singapore time for that pair, repeated on each event for convenience. It can include checks after the event. Blank means no check date was recorded. Scanner activity does not qualify as a check.
