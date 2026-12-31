# Contributing to SafeSG

## Suggest an incident or correction

**One fact and one public source are enough to get started.** No coding, installation or pull request required.

1. Pick a [starter task](https://breaches.01-digital.com/#contribute) or [search the register](https://breaches.01-digital.com/#register?mode=listed&days=0) for the organisation and service. Keep the SG ID for an existing incident.
2. Open an organisation’s public notice, a regulator’s decision, a filing or original reporting. Give its link, publication date, Singapore connection and a sentence explaining the fact. Point to a page or paragraph if possible. For a count, say what was counted, where and whether it was an estimate. Leave other breach databases out of discovery and citations. An outage alone cannot establish exposure.
3. Use the [public evidence form](https://github.com/omniwave-ai/safesg/issues/new?template=evidence.yml). GitHub shows your submission and account publicly. If a search came up empty, link the starting source, say where you looked and leave the answer open.

**Without a GitHub account**, use **Copy template** on the [contribution page](https://breaches.01-digital.com/#contribute?new=1), fill it in and email the text to [hello@01-digital.com](mailto:hello@01-digital.com?subject=SafeSG%20evidence) with SafeSG and the record ID in the subject. This is sponsor 01 Digital’s general inbox. Copying or downloading a template sends nothing. Email reveals your sender address to the recipient.

**Public evidence only.** Keep leaked files, screenshots, identifying details, credentials, private correspondence and links with access tokens out of both channels. Report an unpatched vulnerability directly to the affected service’s security channel.

### Five ways to start

| Record | One question |
| --- | --- |
| [Secura Group · SG-0047](https://breaches.01-digital.com/#contribute?task=starter&id=SG-0047) | Are the SGX announcement and its attachment independent accounts? What does the unit “shareholders” cover? |
| [Mobile Guardian · SG-2027](https://breaches.01-digital.com/#contribute?task=starter&id=SG-2027) | Who received the ministry’s email, and when? Check paragraphs 12 and 13 for any count of records viewed. |
| [Love, Bonito · SG-3225](https://breaches.01-digital.com/#contribute?task=starter&id=SG-3225) | Where do the Singapore and wider counts come from? Does one include the other? |
| [Chicha San Chen · SG-2029](https://breaches.01-digital.com/#contribute?task=starter&id=SG-2029) | Which source disclosed the incident first? What did the later figure measure? |
| [GrabCar · SG-3550](https://breaches.01-digital.com/#contribute?task=starter&id=SG-3550) | Can you find a dated public notice before the PDPC publication about the report sent to nine fleet partners? |

For example, “SG-2029 was public by 19 June 2024. [YKGI’s SGX announcement](https://links.sgx.com/1.0.0/corporate-announcements/9AB16F97QLI0B2NO/4822d6fa4ccf6f376581131e620f7d18a64cd7175712b6700385a4e9b6e36306) identifies the same Singapore membership service covered in [CNA’s 25 June report](https://www.channelnewsasia.com/singapore/bubble-tea-brands-rb-tea-and-chicha-san-chen-report-customer-data-leaks-authorities-investigating-5582856).” The [21 June update](https://links.sgx.com/1.0.0/corporate-announcements/RWG81UDB7N6J3HMZ/903f9e123a7e13a13e9d08272b2707d43410adbcb248b0da32415d7c2a61cbe7) counted 247,185 pieces of personal data. The number of people remains unknown.

### What happens next

A human editor checks external submissions against the original source and existing records. A finding can confirm an existing entry, justify a correction or leave a question open. Accepted changes have a cited record and [edition history](https://breaches.01-digital.com/#releases). Editors should explain the outcome on the issue or pull request without reposting private material.

SafeSG credits contributors on the site only with explicit consent. Tick the optional box on GitHub or request credit under a public handle in your email. Editors should leave the handle off the site by default and never publish an email address or infer consent from a public post. GitHub discussions remain public either way. See [reuse](#reuse) for licence terms.

For an accepted revision, record permission privately. Add only the incident `id`, revision `edition`, approved public `handle` (without @) and `optIn: true` to `data/credits.json`. The Corrections section shows the handle for that record. Leave out names, email addresses, messages and consent receipts.

## Review and edit

The remaining instructions are for people editing the dataset or code. Contributors can stop after sharing evidence. For code changes, follow [Run locally](README.md#run-locally) and describe the behaviour you tested.

1. Check the original disclosure or attributed reporting. Open the cited page and check its date and corrections. Trace syndicated stories to their common source. For a new publisher, add its reviewed host to data/publishers.json. Service monitors are leads only and cannot be used as incident evidence. Confirm the scope in Singapore. Exclude service outages alone, unsupported allegations, overseas incidents without a demonstrated link and regulator activity unrelated to data exposure. Do not use a regulator's finding that a disclosure was lawful as evidence of a breach.
2. Search by service name, affiliates, vendor, date range and source. Compare the affected system, event window, discovery, people and original notice to each possible match, including other additions in the batch. A later story, customer notice, finding or correction for the same event belongs on the same ID. Add a dated update for a material change. Keep the original disclosure date unless evidence corrects it. A recurring brand can have a distinct event. Give retailers separate entries when each has its own affected customers and notice. Cite the common supplier on both without presuming separate attacks. Preserve distinct events covered by a common decision. When the relationship is uncertain, hold for review. Do not add speculative records to the public files.
3. Add or edit one file in data/incidents with a stable SG identifier and UUID. Copy the field structure from SG-0006.json. Assign a new unused ID and generate a fresh UUID once for a new case. Preserve existing IDs and links on correction. Keep evidence close to the claim, including publisher, date and original URL. Add dated material updates with a matching source. Use independent wording.
4. Record public disclosure, incident start, detection, notification and PDPC publication separately. Enter an ISO date for day precision or a timestamp with Singapore offset when established. No assumed midnight. A date based on attributed reporting can predate that source's publication. If the only evidence is a retrospective regulatory release, leave disclosed null until a separate disclosure is located. Unknowns stay null.
5. Assess the affected Singapore service or population separately from its parent and from other organisations in the same report. Use Confirmed when the organisation or authority acknowledges an actual effect on personal data, including documented loss of access. Confirmation of an intrusion alone is insufficient. Preserve impact qualifiers and units. Never add people to records, assume groups are disjoint or sum affected people across services.
6. Refer credible possible exposures to an editor for Reported. Require a specific event and a source linking it to personal records. This can be an issuer confirming unauthorised access to systems holding personal data or to a database where customer record access is being investigated (MoneyMax, iChange), an attributed customer notice describing possible local exposure (Rolex Singapore), or original reporting independently examining personal information where attribution remains unresolved (Mustafa). Describe the uncertainty, leave unsupported fields and counts empty and do not score the exposure. An attacker claim, a ransom, fraud, an outage, a regulator notification or a generic warning alone does not qualify. Check contrary findings. Keep ambiguous geography and unsupported leads private.
7. Review each organisation in a roundup separately. Recheck the original story and other publishers, issuer filings and regulator follow-ups from the first disclosure, even outside the current collection window. Two reports based on one notice count as one account. Reconcile against existing IDs before approval. Reported additions require human approval. Revisit on new evidence and preserve the first disclosure date.
8. Copy the official decision URL into regulatory.publication_url. Use the date the PDPC published the decision. Check data/publications.json for the URL and add its verified date, public organisation name and type if missing. Place an unlinked publication in the index only. Record any fine once per decision. For a combined penalty affecting multiple organisations, give the separate amounts in the summary. The same URL can appear on multiple records. Do not equate a voluntary undertaking with a financial penalty.
9. Advance the release metadata only after checking the coverage cutoff. Run tests, build and browser checks. Review the evidence, date buckets, possible personal data, internal consistency and export diff. Automated checks are structural. They cannot verify a claim. Apply the release rules below. Disputed interpretations need independent review.

## Release verified corrections

The maintainer authorises Codex to publish verified additions and corrections without a separate approval for each batch. A new entry needs a confirmed incident involving personal data, a demonstrated Singapore connection, a dated disclosure and evidence that it is a distinct case. Check direct confirmation from the organisation, a filing or an authority, or two independent original reports attributing confirmation to a responsible party. Trace syndication and repeated statements to a single origin. The public record should reflect the strongest evidence for each claim. An explicit correction can supersede an earlier estimate for the same group and period. A newer article repeating a figure from another story gives no extra confirmation. Preserve earlier facts in the archived edition and explain what changed.

1. Read the original document or attributed interview and check for amendments. Match the organisation, service, event, dates and affected population to the existing ID. Compare against other original sources where available. Cite the precise fact, who confirmed it, when it became public and how it differs from the previous version. Retain the original unit, scope and qualifications. Never use the time a lead was collected as a public date.
2. Hold conflicts, unsupported claims and ambiguous event matches privately. Publish a separately labelled preliminary notice or dated follow-up without human approval when a dated original statement or attributed original report establishes a specific Singapore personal data risk or a material change to guidance. Cite the source, distinguish people on file from people affected and state what remains unknown. Keep preliminary notices out of incident counts and scoring. Unverified allegations alone stay private. Adding a Reported incident to the register, disputed identities, external submissions, merges, changes to scoring rules and original research require human review. An alert, model label or automated test can never establish a fact.
3. Make a new edition for material changes. Preserve the previous cutoff for historical corrections. For later evidence check the new coverage date and describe the cutoff accurately. Keep stable identifiers, earlier sources, change reasons and archived releases. Recalculate affected profiles and add an edition regression test.
4. Use the local [release procedure](collectors/README.md#verified-corrections) after evidence review. Record the Git commit, production version and live checks. If publication is interrupted, compare local, remote and deployed versions before retrying.

## Review the SafeSG harm score

The maintainer authorises publication of scores under the [SafeSG harm score v0.2](https://breaches.01-digital.com/methodology/personal-harm). A separate independent review is optional for these scores. Keep the human review rules above for disputes, rule changes and other editorial decisions.

Check which details the source links to the same group, how they identify someone and who could access them. Use separate groups for different exposures. Record a missing score when the evidence is insufficient. Reassess a group when its evidence changes. Keep group size, observed harm and any extra support needs separate from the score.

The editorial release check runs the [harm review](scripts/harm-review.mjs) automatically for additions and corrections. A date correction can keep the existing result when the evidence and references are unchanged. For other changes, Codex reads the verified record and checks its proposed groups and evidence in a separate pass. The local calculator applies the scoring method. An automated check does not count as independent human review.

Contributors can preview changes without access to the private calibration. Submit the evidence and identify the groups it affects. A maintainer runs the release check before merging. Never copy an old assessment onto a changed record.

## Review the impact profile

Check the source of every number. Identify the people whose information was affected, viewers, recipients, accounts, records, estimates, limits and separate populations. Preserve the source’s unit and geography. Avoid adding possibly overlapping groups. See [SG-3122](data/incidents/SG-3122.json) for an account count that differs from the number of people exposed, [SG-1297](data/incidents/SG-1297.json) for a published sample and [SG-2031](data/incidents/SG-2031.json) for separate providers’ customers.

Start with the incident fields and the optional inputs inside `profile.facts`. Use an empty object for no additional facts. Set `uncertain` if access to the listed fields is ambiguous. Use `limited` only with evidence of restricted distribution of a single name or contact field. Supply `distribution` only with evidence of copying, sale listing or public release from the assessment source. Use `information_source` if a different source establishes the data categories. An explicit `people` entry needs an exact number, the group's description and a supporting URL. For a scope qualification use `profile.facts.scope_note` with a short `label` and a cited `source` URL. Tell readers who was counted, whether the geographic split is known and why figures may overlap. Keep counts from separate incidents at the same organisation independent. Document possible effects separately from sourced `consequences`. Check provider and service names against each `suppliers` citation. Keep all URLs in the incident's source list.

Recompute one record after editing. Substitute the correct ID. Running the command without an ID and flag audits every record without changing files.

```sh
node scripts/profiles.mjs --refresh SG-3122
node scripts/profiles.mjs
```

The version 1 profile preserves the incident-wide rating for existing data users. Never convert it into a group score. Check the explanation against the source and do not edit the derived rating by hand. Document profile changes with a sourced `profile` revision. Future rule changes need independent review, a version, a method update, reviewed examples and a fresh comparison. Follow the release rules above for corrections.

## Record evidence precisely

Use [SG-0011](data/incidents/SG-0011.json) to see how a source role and a short scope statement work together. State exactly what that source establishes. Identify unresolved points such as whether records were read or how many affected people live in Singapore. A newsroom listing can support a title and a date only. The maintained list in [notice-requests.json](data/notice-requests.json) contains open public research tasks. Remove an ID when its original evidence is added and checked. It is safe to leave the incident in the register with attributed reporting if the notice cannot be found.

Use [SG-5144](data/incidents/SG-5144.json) for a local assessment. The [VERIS incident description](https://verisframework.org/incident-desc.html) asks about actor, action, asset and attribute. Keep the source URL in the same record. Use only values in [the SafeSG schema](data/schema.json). Every record needs an assessment and a source for it. Use Unknown when an assessment has been made but the source leaves a particular question unanswered. Do not infer actor identity or motive from the type of incident.

Following the [VERIS attributes guide](https://verisframework.org/attributes.html), distinguish documented access or disclosure (Confidentiality), loss of control with reading unconfirmed (Possession), unauthorised changes (Integrity) and loss of use (Availability). Encryption alone cannot substantiate theft. These are local editorial labels. A VERIS export would need an explicit mapping and validation against the [upstream schema](https://github.com/vz-risk/veris).

When a notice shows only a last update date, put that date in the source date field and set `date_basis` to `Page updated`. Identify separate evidence for the first public disclosure. See [Parking.sg](data/incidents/SG-0001.json).

For later coverage of an existing update, add the article to `sources` and its URL under the dated update’s `reporting` list. Keep the original notice under `source`. Articles after the timeline cutoff can support follow-ups through the separate update cutoff. See [Changi Airport Group](data/incidents/SG-0004.json).

For a reissued decision retain the original citation, add the other URL to sources, and keep one principal outcome. The same approach preserves a related undertaking alongside an existing decision. See [SG-5132](data/incidents/SG-5132.json) and [SG-2024](data/incidents/SG-2024.json). Cite additional documents where they support separate claims.

## Citations, figures and corrections

If a first-party document confirms relevant context but has no verifiable publication day, use the source role `Supporting document` with `published: null`. Cite the page or section and identify what it confirms in `scope`. Keep any month-only information in prose. The annual reporting period, file properties and retrieval time cannot establish the publication date. Use separate dated evidence for timeline entries, counts, assessments and notifications.

For each non-null occurrence, discovery, public disclosure, individual notification and impact, put the exact supporting URL under the matching field in `citations`. The page must be in that incident’s sources. Keep the mapping empty when the only known facts are regulatory. Use the principal PDPC publication for the regulatory fields. Link dated updates and the assessment separately. See [Cycle & Carriage](data/incidents/SG-0031.json) for an example with four dates and several publishers.

Choose a scope for every reported measure in `impact.scope`, `figures[].scope` and any `profile.facts.people.scope`. Use the geographic boundary of that exact group.

| Scope | Evidence required |
| --- | --- |
| Singapore-specific | The source explicitly identifies a Singapore group. Preserve the exact wording about location, residency or nationality. |
| Singapore service | The count belongs to a Singapore service, programme or operation. The location of each person may be unknown. |
| Regional | A named region or a defined group of markets in that region. |
| Global | Explicit worldwide coverage. A multinational company alone cannot establish this. |
| Multiple markets | The figure spans markets and the evidence leaves their full extent open. |
| Unknown | The measured population has no defensible geographic boundary. An office, server location or regulatory proceeding is insufficient. |

When a people estimate is available, name the group in `geography.population_group` using a short noun phrase. Cite it via the population source. For example, use “KrisFlyer and PPS Club members” when a country breakdown is missing. A service can be local even when customers travel. Require a connection between the measured group and that specific operation. Keep the geography unknown if the evidence establishes only the company address or the country hosting its files.

Round larger estimates only in the overview. Preserve the source numbers, qualifiers and units in the underlying record. Compare publications in date order. A later regulatory finding can refine an initial report, and an earlier public announcement can establish a disclosure date. Link both to the existing incident when the dates, organisation and affected system match. A report about a regulatory decision alone does not establish an earlier public disclosure.

Give `geography.basis` a short explanation and put its eligible source in `geography.source`. Keep separate groups, units, earlier estimates and subsets in `figures` with their own qualification and citation. Leave `impact` null if there is no common total. Never add overlapping groups or derive residency from a local service. See [Love, Bonito](data/incidents/SG-3225.json) for a Singapore subset and [Carousell](data/incidents/SG-4179.json) for different units across reports.

For each useful additional source, record `source`, `relation` and a short `note` in `geography.comparisons`. Use `Same figure`, `Different estimate`, `Different measure` or `Context`. Check for a common origin and distinguish updates from separate incidents. Leave the list empty if there is no second source. Use the refresh command above after editing the underlying measures. It computes `geography.scope` and `geography.population_scope`. Preserve earlier estimates and explain any change in the revision history.

For corrections, append a revision with the affected field, the edition, a public source and a short explanation. Keep earlier revisions intact. A change to a citation alongside a factual correction can share that field’s explanation. Standalone source changes need their own reason. A missing ID or a changed UUID fails the normal review path. Handle a withdrawal separately with maintainers. Never reproduce sensitive content in a revision note.

## Reviewing a pull request

The source package includes a [public evidence form](.github/ISSUE_TEMPLATE/evidence.yml), [review checklist](.github/pull_request_template.md) and [pull request checks](.github/workflows/review.yml). The workflow has read-only repository permissions and no publishing step. Keep intake separate from approved records. A link in an issue cannot become a record automatically.

From a standalone register checkout, run `node scripts/review.mjs BASE_SHA` with the full base commit hash to compare stable identities and change reasons. Then run `npm test`, the [offline collector tests](collectors/README.md), `npm run build` and `npm run check`. For new editions, update the release metadata and add the new edition’s accounting regression test.

For external contributions, require a passing review job and independent approval before merge. A second editor should open each changed source and review the dates, unit, group, scope and classification. Record any exceptions in the review. The workflow does not configure branch protection or grant approval.

## When two records describe one event

Check the named parties, event date, group, data involved and the source’s own reference to the other proceeding. The same organisation or a similar count is insufficient. See [Riverfront Residences](data/incidents/SG-0038.json). Retain the earliest stable ID and both sources. Give the second outcome a dated update and cite it in a new revision. Keep the original file unchanged under `data/merged/` and append an entry to [the merge history](data/merges.json). Use the prior ID and UUID, the surviving ID, the edition, the source and a short reason. A retained file is historical evidence and is excluded from all counts. Verify both the standalone and interactive links.

## Working from the source index

Use the unlinked filter to find research leads. Assess the event before legal liability. Where the facts document personal data loss, unauthorised disclosure or access, use Confirmed even if the PDPC found reasonable safeguards. Use Reported for credible possible effects under step 6. Link the decision with outcome “No PDPA breach found” and no fine when that is the finding. Cite the factual passages separately from the legal conclusion. For distinct events dated only to a month, use occurred_month and leave occurred empty. A lawful disclosure alone, review or discontinuation does not establish an incident. Read the linked material before proposing any record. See the [collector guide](collectors/README.md) for optional automated screening.

## First improvements

Find an earlier notice for an incident with a regulatory publication alone, verify the date of a customer notice, or improve accessibility with a regression test. A full fork should remain usable without paid services. Keep raw material, inboxes and local collector state outside the public history.

## Verify organisation marks before publication

Both rapid and scheduled additions go through `node scripts/review.mjs BASE_SHA --verified-release` on the editorial host. After the evidence checks, the publisher looks for an existing mark by organisation and incident, then uses the verified organisation’s own notice to find its homepage. Where there is no such notice, it searches by organisation, sector and country and checks an independent link to the site. Codex inspects the images on a light background at full size and 30 pixels. A same-site PNG that passes these checks is saved locally for that incident only. Automatic acceptance applies within a year of the event or, when unknown, the disclosure. Historical cases, uncertain matches, unavailable sites and other formats go to the initials worklist. A logo lookup failure does not block a verified incident. Keep `.local/mark-checks.json` private. The same edition reuses the result on repeated release checks. Each new verified edition retries one eligible pending case, including on advisory-only releases. A verified recovery can replace only its own pending entry. For this register the operator has confirmed permission to use the artwork. Check the identity and period of each match. Ordinary builds and pull request checks make no network requests for logos.

Run `node scripts/marks.mjs > .local/marks-to-review.csv` after adding incidents. It lists pending checks first, then previously reviewed organisations that still use initials. Both publishers record `pending_since` for unresolved additions. After checking the artwork, replace that field with `reviewed` and document the reason if the initials need to stay. Check every new match in the register and review rows marked `yes`, including repeat appearances under an earlier exception. Keep the generated worklist local. Check the exact entity, service and period against the incident sources. Supply an official website or app listing and a link to the original artwork. A new owner of a former domain may be unrelated.

Check the current official website or app listing first. When ownership, branding or availability has changed, use the historical domain from the evidence. Search the Wayback Machine before accepting initials if a historical URL is known. The worklist supplies a starting date per incident. Prefer an actual event date from the evidence over discovery, notification, disclosure or a later regulatory publication.

Run the first command to inspect a page capture. From the archived page identify the original image URL, then run the second command to stage the artwork and provenance privately.

```sh
node scripts/archive-mark.mjs SG-5186 https://chizzle.com/
node scripts/archive-mark.mjs SG-5186 https://chizzle.com/ https://chizzle.com/release/img/logo.png
```

An optional last argument supplies a documented YYYY-MM-DD date. Use `-` for the image argument during a page-only search. The lookup uses the nearest capture, preferring six months either side and extending to two years. It checks the image capture date independently. Inspect both the page and the staged PNG in `.local/marks/`. Verify ownership, service and period. Reject unrelated namesakes, affiliates and successor brands. Retry service errors later. Keep searches out of builds and reader sessions.

Prefer an organisation’s own logo. A dated group mark is suitable if a source names the organisation as a member and shows that shared branding. A service logo is suitable if the incident explicitly identifies the affected service in its related names and the source confirms the operator. Scope either match to that incident. Record the displayed name, the relationship and the source evidence in `representation` with `name`, `kind` (`group` or `service`) and `basis`. A client, contractor or another subsidiary alone cannot establish the match.

For approved artwork, add a local PNG, JPEG, WebP or ICO data URI to `src/brands.json` keyed by the exact organisation. Include the HTTPS asset URL in `source` and the publisher page in `page` if different. For historical marks use the two dated Wayback URLs, the matching `incident` ID and `reviewed` date. If an archived Wix site links to a thumbnail, record its exact URL in `pageImage` and the original Wix media URL in `source`. Verify the thumbnail URL in the dated page HTML and compare both images. The media ID must match exactly. Use the latest reviewed artwork as the main entry and put earlier full entries in its `variants` array. Each historical image requires an explicit incident match. Use `dark` for white marks. Inspect the small-screen register, incident page and social preview.

For a verified historical recovery on the desk, save the checked PNG in `.local/logo-followup/SG-ID.png` and its matching `SG-ID.json` receipt. Use the actual ID in both filenames. Record `id`, `organisation`, `outcome` set to `verified`, the dated `page` and `source`, `reviewed` (YYYY-MM-DD), the PNG’s `sha256` and any `representation`. The next verified data release checks the existing capture list, event window, same-site identity, bytes and incident scope before including the artwork. Incomplete or inconsistent entries stay private. Do not change an incident or create an edition for artwork.

For unresolved records log the exact organisation, uncovered incident IDs, review date and reason in `src/mark-reviews.json`. Include the domain and lookup outcome or explain why no reliable site was found. Keep initials until verified. Remove resolved IDs and delete empty exceptions. Release review and build both check assignments, provenance URLs and image decoding. Third-party marks are excluded from the open licences.

## Check what a reader can act on

When the incident has a notice, add a review under its stable ID in [data/notices.json](data/notices.json). Record the review date, stage and cited URLs from the incident. Summarise who, which information, what to do and where to get help. Use `null` for unanswered questions. A public statement or promise of contact is insufficient to fill `notified`. Use a dated report for a documented first group, naming that group explicitly. Use `Contact confirmed` for confirmed contact with no date. Keep regulator dates separate. If another authority establishes the PDPC date, use `citations.notified_pdpc` for that statement.

Prefer original organisation or regulator statements and independent reporting. Link readers to official help channels. Never include private notices, identifiers or personal contact details. Check the generated incident page, compare notice counts and inspect the offline export. An editor must read the evidence again after a source changes.

## Reviewing an edition

On [Contributor tasks](https://breaches.01-digital.com/worklists.html), choose a question, open the cited evidence and use **Prepare correction** to copy a note or download a template with the record ID and field. The task CSV includes the reported figure, its unit and scope, and the reason a people count may be unavailable. A search or CSV download uses released data alone. Never send private correspondence, customer files or leaked information.

After a change to any released export, use the next edition number in `data/release.json` and follow the existing evidence review. Maintainers can save an approved edition after all checks pass.

1. Run `npm test`, `npm run build` and `npm run check`. Check the public files in `dist/manifest.json`.
2. Run `npm run freeze` against that build. Only approved public export names are accepted. The command validates the hashes and saves the edition in `data/editions/`. It saves the public harm CSV and JSON separately in `data/assessment-editions/`, tied to the same manifest. Keep both files. A repeat with identical exports is safe. Use a new edition for changes to published assessments.
3. Run `npm run build` again and verify the new release in `dist/releases.html`. Check API paths, current and retired record IDs, and the manifest. Keep the new snapshot in the source package. Publication is a separate step.

Earlier archives are byte-preserved copies of their original exports. Correct factual errors through a later edition and a sourced revision. The review workflow checks that prior snapshots have been preserved.

## Reuse

Only contribute original work you can share under the [MIT licence for code](LICENSE) and [CC BY 4.0 for data and documentation](LICENSE-DATA.md). Cite third-party publications by link. Do not upload source articles or personal information.

When you read an original source and check its evidence, append its incident ID, exact public URL and Singapore calendar day to `data/source-checks.json` using the examples there. A new citation must appear in a saved edition before its check can be published. Keep earlier checks. Never infer access dates from crawl logs, article timestamps or edition names. The build generates source history from public editions automatically.
