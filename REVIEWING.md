# Review a SafeSG finding

SafeSG is building a public record of Singapore-linked data breaches. We welcome people who can check one claim, reproduce a calculation or explain where our interpretation goes too far. You can take part without writing code.

## Try a published example

Download the [July–September 2026 verification ZIP](https://breaches.01-digital.com/reports/2026-q3.zip). It contains the source edition, the evidence table, the definitions, a Python check and checksums.

1. In the evidence CSV, keep rows where `in_timeline` is true. Count unique IDs, then group them by `listed_by`. A PDPC publication may concern an incident disclosed in another period.
2. Check an incident against its original source. Note what the document establishes and which questions remain open. Compare your result with the [published brief](https://breaches.01-digital.com/reports/2026-q3).
3. Send a correction through [Contribute](https://breaches.01-digital.com/contribute). Include the edition, ID, source URL, page or paragraph, what you expected and what you found. For a calculation, include the filters, units and steps.

## Check a SafeSG harm score

Start with the affected group and the sources on its incident page. Check which details were exposed together and whether the evidence supports the four factors in the [scoring method](https://breaches.01-digital.com/methodology/personal-harm). Flag any missing information or overlap between groups. The exact weights are private. You can check the evidence and interpretation without reproducing the number.

[Suggest a correction](https://breaches.01-digital.com/contribute) with the incident ID, affected group, method version and the source passage that would change the assessment. Leave out personal details.

## Review original research

We are seeking independent readers for a study of the interval from documented notification to the PDPC to publication of an outcome. If you have experience interpreting source documents or working with empirical data, contact [01 Digital’s general inbox](mailto:hello@01-digital.com?subject=SafeSG%20research%20review) with your preferred role. No affiliation is required. Please keep private records, leaked material and personal information out of submissions.

- **Calculation review.** Work from a fixed edition and definitions before reading the results. Use your own method. Record missing dates, repeated publications and the effect of changing the unit of analysis.
- **Source review.** Check original documents, including cases you choose yourself. Distinguish complaints, regulator notification, public disclosure and contact with affected people. Mark inaccessible evidence as unverified.

The maintainers agree on scope and timing with each reviewer. Disclose previous involvement in the analysis, prior access to results and relevant interests before starting. A contributor can help correct their own work. A separate reviewer should assess that work independently.

We retain original responses, compare results, document disagreements and repeat any affected calculation after a correction. If inputs change, we identify the new edition. We describe the scope and limits of a completed review alongside the published finding. We ask separately before crediting a reviewer. A review of a sample does not establish the accuracy of the entire register or imply institutional endorsement.

## Cite or reuse a finding

Include the edition link, question, date basis, filters and units. Credit the original sources and [SafeSG contributors](LICENSE-DATA.md). Identify your changes. If you publish a story, paper, dataset or lesson using SafeSG, we welcome the public URL and edition at [01 Digital’s general inbox](mailto:hello@01-digital.com?subject=SafeSG%20published%20use).

## Reconstruct a new or revised incident

For every new incident and every material change, review the seven questions below. The lead, affected groups and timeline already cover part of the story. Use the account to explain what those sections leave out.

1. What happened, to which service and in which period? Match the organisation, event, system and people before combining accounts.
2. What raised the alarm? Record a warning, customer complaint or investigation separately from first access and public disclosure.
3. How did events unfold? Attribute the explanation. Keep a suspected cause conditional.
4. What contributed? Distinguish a proven cause from a weakness found later. Keep technical descriptions high level.
5. Who experienced an actual effect? Preserve count units, overlap and geography. A risk assessment cannot establish harm or copying.
6. What did the organisation do? Distinguish steps completed, work in progress and commitments. Check who acted when a supplier was involved.
7. What followed? Include relevant findings, orders and later corrections. A fine or publication date alone rarely explains the outcome.

Start with the original notice or filing and the regulator’s full decision or undertaking. Check follow-up reporting for contradictions. Two articles based on one notice provide one account. If a question is unresolved, omit the claim or state the precise limit in the evidence. Avoid boilerplate, repetition, personal identifiers, leaked material and instructions for reproducing an incident. Refer possible exposure and disputed cases for the existing human review.

### Check beyond the existing sources

For every new or revised incident, search outside the register before drafting. Use the organisation, aliases, service, supplier and event year. Look for the regulator’s full reasons, court outcomes, parliamentary follow-ups and original reporting. When another organisation handled the data, check its notices and the relevant overseas authority. Search for later corrections even when the initial notice looked complete.

Compare the origin and contents of each lead against the registered links, including links under other IDs. Open the passage and match the event, dates and affected group. Keep a parent company’s response separate from local exposure. If accounts disagree, check what was measured, when each party knew it and whether the figure was provisional. Distinguish an email date from publication and people from records or incidents. Where the conflict persists, attribute each supported account or omit the disputed detail. A search excerpt or redirect alone cannot support a change.

In the private review queue, record the searches, source and passage, and choose a fuller account, a targeted edit, verification needed or no change. Record what the new evidence changes or why the account should stay brief. Revisit open questions when a new decision, correction or supplier notice appears. Keep the same ID and document material changes in the revision history.

### Write the investigation

Read the full decision before drafting. Trace what someone noticed, what they checked and how that changed their understanding. When a first fix failed or a review missed earlier activity, explain why that mattered. Distinguish the cause investigators established from other weaknesses they found. Include the evidence behind any disagreement over dates, counts or responsibility. End with the practical changes and what remains unresolved.

Use the queue’s word count and missing topics to identify questions for a second read. Neither is a publication target. A brief notice can support a brief account. For complex cases, allow roughly 300–600 words of body text when the evidence supports a reconstruction. If a draft feels thin, check the original findings for a missed warning, a decision that delayed action or an explanation of how investigators narrowed the affected group. Stop when the next paragraph would repeat a fact or guess at a cause. Keep the lead focused on the main consequence and the timeline focused on dates.

For longer accounts, give the first fact a `heading` and add another at each turning point. Write a specific heading such as “The checkout problem returned”. Facts without a heading continue the preceding section. The reader displays these paragraphs in array order. Keep each paragraph tied to its source and precise locator. Check that the headings alone tell a coherent story without overstating the findings.

### Editorial workflow

Run `npm run review:context -- .local/review-YYYY-MM-DD.csv` with a fresh filename. The queue prioritises new or changed records with at least five events, five sources or four reported figures. Inspect the original material for each pending ID. A clean queue indicates structural coverage only.

In `data/incident-context.json`, add an entry under the permanent ID with its `uuid`, `revision` from the reviewed row and a `facts` array. Use one short paragraph per source and topic. Each fact needs `kind` (signal, finding, impact, response, outcome or unknown), `text`, an exact listed public `url` and a `locator` such as a decision paragraph, page, section or dated statement. A new source belongs in the incident first. When the only finding is a material uncertainty, cite what the source actually says and what it leaves open. Never refresh a revision hash without reviewing the changed evidence.

Run `npm test`, `npm run build` and `npm run check:incidents`. Check the page and its source jumps at phone and desktop widths. The build and freeze checks reject missing or stale notes and links outside the record. A reviewer must still verify the prose, source passage and degree of certainty. Keep the previous edition intact. Revisit the account if a decision, notice or correction changes the evidence.

## Reader headlines

Run `npm run editorial` for the editor prompt and records with new or changed evidence. Use `npm run editorial -- SG-0066` to review one record. Follow [the newsroom prompt](scripts/editorial-prompt.md), edit `src/newsroom.json` and run `npm run editorial -- --check`. The build checks the original evidence revision, headline, recent deck and uncertainty labels. Human review is still needed for factual accuracy. Public reader copy is maintained separately from the research record so citations and archived editions remain reproducible.

For the new Impact CSV use `potential_harm` with `harm_coverage` and `harm_method`. A partial assessment covers the rated groups only. Consult harm.csv for the exact groups. The separate legacy_profile_rating and legacy_profile_reason fields retain the earlier profile model for comparison. Frozen exports and v1 JSON retain their original schema.

A later disclosure belongs in the existing incident’s sourced `updates` unless it describes a distinct event. Run `npm run editorial` after changing the evidence. The packet includes all records for each affected organisation, dated follow-ups and later PDPC outcomes. Follow the newsroom prompt for `developments`, `decision`, `topic` and `overview`. A changed or missing development, duplicate topic or missing comparison requires review before release. Run `npm run check:hosted` to check the static and interactive homepage and organisation links.

### Reader accounts and assessment coverage

Run `npm run --silent editorial -- --coverage` for the review queue. Filter by status, date, the unit and geography of the impact figure, and the evidence gaps. Prioritise material new information, sensitive exposure and large local populations. Counts of records, sessions and people are not interchangeable. Keep reported cases separate. For each selected record use `npm run editorial -- SG-2017` (substitute the ID) and follow the reader instructions. Every incident requires a reader account. Missing articles and changes to the underlying evidence enter the default queue and block the build. Check that each affected group has a distinct label, an explanation and a citation. Compare coverage before and after a review, keeping confirmed and reported cases separate.

Run `npm run editorial -- --check`, `npm test`, `npm run build` and `npm run check:incidents`. Confirm every group has a source and its own explanation, observe the expanded research notes, and inspect both desktop and mobile. Existing research release requirements still apply. A headline change affecting the frozen RSS export needs a new edition.

### Reviewing the minimum confirmed exposure

Use `npm run --silent editorial -- --minimums` to list confirmed cases with documented access, copying, sale offers or publication and a gap about specific fields. This is a research queue. Inclusion alone establishes nothing about the group awaiting review. Save the original IDs before editing so reassessment cannot silently shrink the batch.

Follow the minimum disclosure instructions in the newsroom prompt. For amended incidents, refresh the sourced notes before running `npm run review:harm` on the editorial host. The assessment packet includes current notes from matching dated sources. For an unchanged incident with new research notes, prepare a new draft edition and run `npm run review:harm -- --reassess SG-0021` with the relevant IDs. This also processes changed records. A repeat run uses saved decisions only while the evidence packet, method and calibration still match. Use the existing private calibration and publicGroups validation for revised groups and preserve unrelated work. Keep all private evidence and factor inputs outside the public files. Check actual publication status and avoid edits to frozen editions.

The automated check catches unsupported field combinations and some common qualifiers. Reviewers must still verify that access was confirmed for this group and the source supports every factor. The coverage export counts assessed groups. It does not measure the proportion of people affected.

### Reopening an assessment

After pulling the private scanner report, run `npm run --silent editorial -- --reopened`. A path after the flag selects an archived report. Check the scan time. A missing check is an error. A source can match several events and a case can have several versions awaiting comparison.

The same report puts stale evidence, corrections and source revisions first, followed by leads matching an open question and then other leads. Each question reuses the published explanation and its source numbers. A match can include a denial. Where available, `lastSourceReview` dates the last recorded decision for that source and incident. Leave it blank if the scanner has no receipt. The scan date is separate.

1. Compare cited revisions first. For new articles, decisions and undertakings, confirm the organisation, service, event date and group. Record unrelated events separately. A name match or a negated phrase is only a lead.
2. Read the original alongside the current sources. Compare the units, location and group for changed counts. Check exactly which fields were accessible together, whether copying or publication was established, any misuse, and any loss or restoration of access. Corrections can lower a finding too.
3. Resolve cosmetic changes using the exact URL and observed version in the existing recheck queue. For new reports, use the existing discovery disposition after checking every possible event. Leave unresolved evidence open. A new version requires its own review.
4. For material changes, add the dated source, update the incident and sourced notes, then follow the reassessment steps above. Compare the old and proposed group findings and cite the reason for each change. Freeze a new edition after review. Preserve every older edition. Never publish the private queue.

### Service disruption and recovery

Run `npm run --silent editorial -- --disruptions` to list the required cases, source URLs, evidence keys and current findings. Check the original decision, appendices, provider updates and dated follow-up reporting. Confirm the event date, entity and affected environment. Read the prompts in `scripts/editorial-prompt.md` before choosing labels.

In `src/disruption.json`, set `outcome`, `effect` and `source` for the interruption. Add `support` for a second citation when needed. Set `recoveryStatus`, `recoveryScope`, `recovery` and `recoverySource` separately. Both sources must be in the record. Leave the scope empty only for unconfirmed recovery. Refresh the evidence key after rereading each finding. Update the practical advice, check both layouts and run `node --test test/disruption.test.mjs` plus `npm run editorial -- --check`. Revisit both findings on new evidence. Personal harm, rankings and population counts remain separate.

### Cited article review receipts

Group private flags by URL and observed version. Check each linked incident separately, even when two incidents cite one article. The scanner ignores known page furniture and whitespace. Changes to dates, titles, numbers, negations and other article text remain candidates. A new baseline never clears older pending work.

1. Use `python3 -B collectors/revision_review.py .local/decisions.json --draft` to prepare a private template for pending versions. Read the source and compare with the incident, current notes, original excerpt and stored count and geography signals. Remove unreviewed items from the proposed batch. Enter one specific reason per incident. Keep unresolved conflicts open.
2. Use `verified` only when the reviewed version matches exactly. Use `superseded` when an unavailable older version has been overtaken by a reviewed current source and every material question has been reconciled. This does not certify the missing wording. Never decide on count matches alone.
3. Run `python3 -B collectors/revision_review.py .local/decisions.json` for a fresh source comparison and in-memory preview. After approval, use the same command with `--apply` on the authoritative scanner under its cycle lock. Do not write to the laptop replica. A changed publication day, changed article, missing incident or conflicting receipt stops the batch. The next scan refreshes the report. Verify the receipts and queue after the scan.
4. Keep decisions in private scanner storage. Report URL versions and incident flags separately. If a superseded version returns, review it again. Use the established edition process for material changes.
