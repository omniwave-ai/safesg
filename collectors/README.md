# SafeSG collection and verification

From the project root on macOS or Linux, use Python 3.10 or newer and Node 22 on PATH. The read-only impact audit uses only the Node standard library. The website can be built separately without a database, network collector or model.

```sh
python3 -m venv .local/venv
.local/venv/bin/python -m pip install -r collectors/requirements.txt
.local/venv/bin/python -B -m unittest discover -s test -p '*_test.py'
.local/venv/bin/python -B collectors/pipeline.py --fetch 10
```

For assisted review, use a signed-in Codex CLI on the operator machine. The model receives limited public excerpts. It uses the operator’s existing allowance. Skip the Codex option for a model-free run.

```sh
codex login status
.local/venv/bin/python -B collectors/pipeline.py --fetch 12 --codex 10
```

These commands run one cycle. Installing the project creates no scheduled tasks. SafeSG uses a dedicated, always-on host for the full two-hour pipeline. Editorial review runs separately. The signed-in operator can invoke `python -B collectors/scheduled.py` on that host every 15 minutes and at login. It runs the second command every two hours on the even hour in Singapore, from 00:00 through 22:00. A late start checks the current slot once. It cannot recover a feed item that disappeared during downtime. A missed delivery retries the verified summary without repeating the scan. Inspect `.local/scheduler.json`, the matching status receipt and the full cycle report. The last 168 private scan reports are retained in `.local/scanner-cycles/` so editors can review changes after an absence.

Use one writer for the private database and receipts. Keep the active host on the reviewed release and verify its edition after publication. Mirror reports over an authenticated private connection for review and write search outcomes on the active host. Keep the signing key, queue and machine-specific launch and sync configuration out of Git. A file lock rejects overlapping pipeline runs. A nonzero exit flags failed discovery, retrieval or screening, an incomplete audit or a conflict with an authoritative publication. An individual news article with conflicting dates or restricted access stays in private review. Inspect missing evidence and the last completed timestamp even on success. A missed poll cannot show that nothing happened.

## Private historical follow-up

Run `python -B collectors/history.py` after the main cycle. It checks the public CPIB, Ministry of Home Affairs, Ministry of Law, GovTech, Ministry of Transport, MINDEF and Ministry of Social and Family Development sitemaps for possible incidents and parliamentary replies. It also checks recent Singapore Courts judgments, including the judgment text when the citation matches. Results are leads. A reference to a law or an allegation may be unrelated to any new incident. The latest judgments page can miss older decisions. Only links, check information and document fingerprints persist. Previously checked judgments are eligible again after seven days.

The private report includes missing disclosure counts and any known dates for occurrence, detection and PDPC notification. Use those dates as search windows. Never promote them to public disclosure dates without separate evidence. Archive checks are separate from the 18 core checks on the website.

Use the initial `research_next` list in `.local/historical-discovery.json` for the entire cycle. Recording a result refreshes the list. The legacy `search_next` field contains the same IDs. Use `python -B collectors/history.py --queue-only` to rebuild the private list without polling the publishers.

Each batch reserves one of three places for leads or new evidence and two for the wider backlog. Empty places pass to the other group. Within a group, new matches or reopened cases come first, then unchecked cases, then PDPC publications from 2019–2025 and the largest reported figure within each period. The returned batch starts with the 2019–2025 group, largest first. Figures may use different units and are never added. An unavailable search is eligible again after two days, an unresolved earlier lead after seven and a routine search after thirty. A later news report on a penalty does not close the case.

Recent original reporting or first-party notices in `.local/review.json` can trigger an earlier review when the main collector finds a possible incident ID. Check the entity, event, affected population and timing against the original PDPC material. A matching name alone is weak evidence. Check related services, company filings and archived public notices. A capture only establishes what was visible by that time. Use the actual publication date printed on the notice. Distinguish an incident, private contact and a regulatory filing from public disclosure.

Record each outcome with `python -B collectors/history.py SUBJECT RESULT`. Use a current undated incident ID or `SGX` for the separate search of indexed filings at `site:links.sgx.com`. Verify the original filing and its broadcast date. The public search can miss filings.

After verifying the original announcement and broadcast time, use `pdftotext verified-public-filing.pdf - | python -B collectors/verify.py --sgx-text` for one public SGX attachment. It submits only a filtered excerpt for private triage, validates the supporting passage and prints the suggested label without saving the attachment or changing the queue. Read the full filing even when the excerpt misses later details. Record the source, date, issuer, service and uncertainty in the private review. Route `possible` to a human for Reported review. Never supply private files or leaked material.

Reported incidents remain in notice follow-up beyond 30 days until resolved. A late mention of personal details in a long article can replace part of the opening excerpt. Separated passages cannot be quoted as one.

| Result | Use |
| --- | --- |
| `unavailable` or `no-new-evidence` | Distinguish incomplete access from a completed search. |
| `lead --url URL --published YYYY-MM-DD` | A relevant dated source still needs corroboration. |
| `propose --url URL --published YYYY-MM-DD --disclosed YYYY-MM-DD --basis original-report` | A reviewer matched the incident with dated public evidence earlier than the PDPC publication. Also accepts `public-notice` or `attributed-statement`. Only the latter permits a later source expressly dating an earlier public statement. |
| `reopen` | Return a previously proposed case to research. The receipt history remains intact. |

Check `date_review`, `conflicts` and `review_matches` before editorial review. Proposals pause further routine searches. New evidence for pending cases remains visible. Separate private proposals in `.local/historical-triangulation.json` and `.local/disclosure-review.json` also pause routine searches. Group matches remain open. No command changes the register or the public scan status.

Optional `.local/historical-context.json` holds a `cases` map keyed by incident ID. Each entry must match the record's `uuid` and `pdpc` publication URL. It can provide `aliases`, an approximate `event_hint`, a research `question`, prior `sources`, a `lead` flag and an editor-curated `pinned` list of exact public URLs such as archived company notices. A pin only permits recording that specific URL on that case. It grants no automatic fetch or publishing rights. Keep personal data out of notes and search terms.

## CSA public guidance

The existing CSA sitemap check also updates `.local/csa-review.json`, independent of the incident queue. Verify its `checked` timestamp against the current cycle. On the first pass the collector selects pages modified within seven days. Later passes flag new URLs and changes to modification times. Flags remain available for fourteen days. A missing section, a large unexplained drop or a malformed response leaves the last good file in place. Treat stale results as unverified.

Read each original alert or advisory. Confirm its visible dateline and current applicability. For a potential public warning, identify who needs to act, what they should do, the official link and when to review it again. Separate advice to service operators from action consumers need to take. The page modification time is only a reason to recheck. These links never create incidents or trigger public warnings.

## Sources

The reviewed entry points live in [direct.py](direct.py) and [discover.py](discover.py). There are 18 checks, including multiple feeds for some publishers. No breach tracker or third-party incident database is consulted.

| Channel | Collection | Editorial use |
| --- | --- | --- |
| News | CNA Singapore RSS and data breach topic, The Straits Times and The Business Times Singapore feeds. The fast inbox also checks AsiaOne Singapore, Zaobao Singapore news and finance, The Business Times Companies & Markets and SG Kopitiam RSS headlines | Locate reports, attribution and earlier notices. Undated headlines are private leads only. Verify each article date at the publisher before using it. |
| Independent publications | Mothership XML listing, MS News general and topic feeds, The Independent Singapore | Look for local reporting and different perspectives. Check for republication of the same statement. |
| Public authorities | HSA, MDDI, MOE, MOH and CSA sitemaps, Singapore Police Force newsroom, [PDPC decisions](https://www.pdpc.gov.sg/organisations/regulations-decisions/enforcement-decisions) | Read official notices, parliamentary responses and original decisions. A question in Parliament can contain an allegation that the reply disputes. |
| Direct citations | Reviewed article paths including YMCA of Singapore, SPH Media, M1, Instructure, StarHub, GovTech, MINDEF, Income Insurance, Singlife, Lianhe Zaobao and Computer Weekly | Check original article metadata when already cited. These extra sites do not all have discovery feeds. |
| Availability | [Honk Radar Singapore](https://radar.honkwatch.com/country/sg), [Cloudflare status](https://www.cloudflarestatus.com/api), [Google Cloud status](https://status.cloud.google.com/) | Service observations only. The local monitor reads the Singapore status panel and ignores the news stream. Provider histories use Singapore region labels and can include past or resolved incidents. |

Outage observations live in a separate table. They cannot enter the incident queue, model input, timeline, counts or downloads. Check a provider explanation and find evidence of an actual personal data incident before considering a separate entry. An outage signal need not reflect a provider-confirmed failure. An empty regional result covers only the history the provider returned.

## What the checks establish

1. Poll the fixed entry points, retain successful observations and record errors separately. Retry a failed feed once. Empty or unrecognisable markup is a failed check. A valid news feed with no matching stories is a successful check. Keyword filters and rolling feed windows can miss material.
2. Normalise references and retain the publisher URL for fetching. Only approved HTTPS paths are eligible. Feed links must belong to the expected publisher. Redirects, oversized responses, unsupported formats and access barriers require review. URLs observed in several feeds share a candidate. A new citation in an incident reconciles on the next run.
3. Fetch up to 50 new pages per run. Parse the article or decision summary, record its fingerprint and convert timestamped articles to Singapore dates. An article date does not establish when an event happened or when customers were contacted. The default `--refresh 4` rotates through up to four previously fetched, approved primary notices per run. The range is 0 to 12. Outside the recent rotation, check each eligible primary source at most once in 24 hours, oldest checks first. The seven Singapore calendar days ending today have up to four additional slots for recent primary or news citations. Each URL waits at least four hours between rechecks in that rotation. The historical slots are kept separate. A separate rotation checks up to two eligible news citations on incidents with no figure and waits at least seven days per article. Setting `--refresh 0` disables all rotations. They exclude manual citations, regulator PDFs and unsupported pages. The two insurer notices use the visible, incident-specific dateline because general site metadata can change. The exact Love, Bonito help article can be read through its official public help centre API. Verify the article identity and distinguish creation from later edits. Compare the title, source date and text digest to the baseline. Differences are prompts to read the original, since publisher layout changes can also affect extraction.
4. Optionally screen one batch of up to 12 previously unscreened excerpts, separating news and notices from PDPC summaries. The ephemeral CLI runs with shell, agent and web tools disabled. It receives a row number and up to 1,600 characters of filtered public text. Filtering is imperfect. Never supply leaked records or private material. Missing, repeated or unsupported classifications and passages invalidate the whole batch. The accepted labels are exposure, possible, unclear and other. A new rubric invalidates prior screening fingerprints. Open items return to the bounded screening queue. The private “Review for Reported” task requires an editor to apply the [incident criteria](../CONTRIBUTING.md), including when the same article mentions an existing record. For SGX searches, read the actual attachment and apply the same test to each affected service. Establish the Singapore link, the specific system or notice and the personal data connection. A system intrusion alone is insufficient. Record the remaining uncertainty and look for contrary evidence. Reopen held and unclear stories across publishers from first disclosure, independently of the recent-news window. Check Reported records for corrections and confirmations. The collector never approves publication. A verbatim match establishes where the suggestion came from. It cannot determine if a claim is true.
5. Evaluate the facts separately from PDPA compliance. An exposure goes to incident or duplicate review even when the PDPC found reasonable safeguards. A possible effect goes to Reported review. Read the full decision if the summary is unclear. An authorised disclosure alone does not establish an incident. No classification publishes a record. Compare the index date and publication type with cached PDPC metadata. Only the aliases in [aliases.json](aliases.json) count as equivalent regulator links. [holds.json](holds.json) records earlier unresolved regulator cases. [decisions.json](decisions.json) ties newer context and hold decisions to the reviewed summary digest. Discovery applies those decisions only to matching cached summaries and reopens the item if the stored digest changes. A summary check cannot detect a PDF replaced in place. Reopen and compare the actual document when reviewing a ruling. Check date agreement for news and notices separately. Potential duplicate IDs come from organisation or alias mentions. Preserve all possible matches until an editor determines the event.
6. For incidents with non-PDPC evidence, list publisher hosts with matching dates and names, primary-source matches and literal hits for the stored figure. A missing name may reflect a translation or short excerpt. A matching number can refer to a different unit or region. Multiple publishers can repeat a single account. Read the full evidence and record the scope, date, qualifiers and source for each material claim.

## Checking discovery

The fast Worker and local feeds share extra headline patterns in [news-terms.json](news-terms.json). Tests in both runtimes replay the same positive and negative examples. This extends the existing filters while leaving publisher, path and duplicate checks in place. New matches are private.

Each two-hour cycle runs the local keyword filter on cached titles and paths for cited URLs on monitored news sites. See `run.headline_replay` for matched, unmatched and unavailable counts, and `run.headline_misses` for the unmatched URLs in the private review file. Titles missing from the cache and failed retrievals are counted separately. This measures recognition of known examples only. It cannot show which stories appeared in a feed, how early the system saw them or the number of missed incidents nationwide.

Each private run records the cause of a missing title in `run.headline_cache_gaps`. An uncached citation has never been fetched into this store. A failed retrieval and a missing title are different cases. `run.discovery_metrics` tracks the oldest outstanding item in each queue, failed checks and the number of distinct URLs seen on more than one monitored news feed. These counts span the retained feed history. Two publications reporting the same story can have different URLs. The scanner sends none of these review fields to the public site.

### Weekly reconciliation

The two-hour collector writes a private snapshot for the last completed Singapore Monday–Sunday week to `.local/discovery-weeks/week-YYYY-MM-DD.json`. The filename uses Monday’s date. In unattended mode, `--wait-for-searches` keeps the week open until a receipt for all six publisher searches is available. Feed observations and full verification continue while the comparison is pending. The next run saves the closed snapshot once. Subsequent runs reuse the summary in `run.discovery_week`. A measurement error is isolated from the queue and public status, and a missing report is retried on the next cycle. The benchmark runs inside that cycle and stays private.

Before the first scan after Sunday, do the following in order.

1. Use the previous Monday through Sunday in Singapore time. Before looking at queue matches or citations, search each of CNA, The Straits Times, The Business Times, Mothership, MustShareNews and The Independent Singapore by domain. Run both a breach and data loss search (data breach, personal data, data leak, exposed records) and a response search (ransomware, unauthorised access, notified customers, PDPC). Include Singapore, restrict publication dates and verify dates on the original pages. Check the publisher archive or topic page as a second route where available. Preserve links to inaccessible candidates and search limitations in private notes. Do not use another incident register.
2. Group related reports under a short private `event` label using the organisation, affected service and incident dates. Keep follow-ups in the same group. Separate different events involving the same company. Use `report` for original coverage or follow-ups, `context` for analysis and `unrelated` for false matches. Only reports enter the denominator. A merged or ambiguous story needs manual reconciliation before it can count as a grouped report.
3. Append verified URLs to the private JSON array `.local/discovery-sample.json` before closure. Preserve previous rows. Use the original publisher URL once. For example, `{"url":"https://www.straitstimes.com/singapore/example","published":"2026-12-10","assessment":"report","event":"service-incident-1"}`. The optional `decision` (include, exclude or hold) and `reviewed_at` (timestamp with offset) require an actual human decision. A search is never an editorial decision.
4. Record each publisher outcome with the same Python interpreter as the pipeline. Replace MONDAY with the ISO date and each STATUS with `complete` for a completed search including genuine zero results, `partial` for incomplete searches or unreadable candidates, or `blocked` for an unavailable publisher. Never record success for an unattempted search. If the comparison fails, proceed with collection and flag the gap. Never attach a later search to a frozen week.

```sh
python -B collectors/benchmark.py --record MONDAY cna=STATUS straits_times=STATUS business_times=STATUS mothership=STATUS ms_news=STATUS independent=STATUS
```

The receipt binds the week, outcomes and assessed sample. The pipeline writes the snapshot and regenerates `.local/discovery-weeks/benchmark.csv` from closed weeks. Inspect `run.discovery_week.benchmark` for limitations. A matching receipt proves which sample was recorded. It cannot prove that a search found every report.

- Compare `weekly` citations and filings with `independent` original articles.
- Each successful local news check retains hashes of articles dropped by headline rules in `poll-YYYY-MM-DD.json`. For manual spot checks, the collector also keeps up to two example URLs per feed per day, one with a topic word in the path and one control, using the lowest date-and-URL hash in each group. These `unreviewed_examples` come from approved article links before headline matching. They are separate from the independent sample and cannot detect stories absent from the feeds.
- A full publisher day requires a successful check of every monitored feed in each of six four-hour Singapore windows. These reporting windows stay fixed so comparisons with earlier weeks remain meaningful. The report separates ongoing days, partial coverage, failed checks and missing history. A filtered article has retained evidence of rejection. An unobserved article had a full day of checks but may never have appeared in a feed. An observed URL can have been picked up later. Check `intake_period` for timing and `filtered_on` for earlier rejections. Multiple channels carrying one URL count once. Separate articles can cover the same incident. Neither sample establishes national coverage.
- `snapshot` describes the full retained history. The commands below remain separate rolling seven-day checks that include the scan day.

Run `.local/venv/bin/python -B collectors/discovery_week.py` for a provisional view through the latest scan. It reads the local database without contacting publishers and writes `.local/discovery-preview.json` and `.local/discovery-weeks/benchmark-preview.csv`. It leaves closed weeks unchanged. Compare the following measures before drawing conclusions.

- Compare only rows marked `comparable`. The three percentages measure sampled articles seen in feeds by Sunday, grouped events with any such article, and events picked up on their first sampled publication day. Each uses its entire respective sample as the denominator. A same-day follow-up cannot mask an earlier delay. Later pickups stay separate. A zero for a fully observed nonempty sample differs from a blank rate. Missing checks, incomplete searches, unknown timing, ungrouped reports and empty samples suppress rates. This is a benchmark of the selected news feeds. It cannot estimate all breaches or time to editorial publication.
- `sample_events` counts only explicit groups and shows how many reports remain ungrouped. One observed article can establish feed coverage for the group. Several publisher domains can still cite the same statement.
- `sample_feed_day` compares publication and the earliest retained feed evidence by Singapore date. Each new local check and validated Cloudflare entry preserves its earliest observed time by URL and channel, even for known citations. Historical timing can be unknown. A stored import time, a later edit and the latest poll cannot establish original feed intake. `sample_intake` refers separately to candidates created via feeds.
- `sample_retrieval` checks the latest local evidence entry for each sampled report against the publication day. Failed, incomplete, conflicting and missing receipts are separate. A dated copy can exist without feed intake. Fetching a page establishes neither accuracy nor editorial approval. Check `shared_urls` for overlap with cited coverage and keep searches beyond monitored publishers separate from the feed denominator.

```sh
.local/venv/bin/python -B collectors/discovery_review.py
.local/venv/bin/python -B collectors/discovery_review.py --check-missing 10
```

The first command is offline. The second optionally reads up to ten uncached news citations from the approved original publishers, matching the published date before testing the current headline. Both replace `.local/discovery-review.json` using a read-only database snapshot. Neither updates the evidence store, changes the queue, publishes a scanner result or creates a schedule.

- Review `weekly` for cited news and SGX filings published in the seven Singapore days ending on the last scan date. SGX lead receipts are listed separately from news feed observations. Reconcile alternative URLs against the actual filing. An empty feed list can mean an article predates monitoring or fell outside a feed window. Check the first successful local poll and the original story before treating it as missed.
- Compare publication and candidate intake by Singapore calendar date. The optional interval in seconds measures the time from feed intake to the first model screen. Imported citations do not establish first observation. The earliest retained frozen edition is a citation reference. Human editorial review and public deployment times remain unknown without their own receipts.
- `multiple_feeds` reports repeated URLs across feeds, while `previous_outcomes` retains excluded and contextual items for false alarm checks. Compare the unmatched headlines, including indirect wording and coverage of other subjects, against these examples before adjusting either collector. A live blog or site map may contain less text than the article.

## Recent sources and notices

The private worklist marks sources first observed within 24 hours using a timezone-aware local collection timestamp, even for an old article newly discovered today. The separate publication date identifies the article. A failed or undated check cannot be counted as a timely disclosure. Newly observed review candidates come first, excluding regulator decisions and items screened as unrelated. Treat every suggested match as unverified.

Review `run.notice_audit.next` and `.local/notice-review.csv` alongside the historical search queue. An unresolved change takes priority at any age. Reported cases stay open regardless of age. Other follow-ups look back 30 Singapore days at cited publications, disclosures and dated updates. Check whether an announcement was a plan, an in-app check or actual individual contact. Read the organisation’s latest statement and compare it with original reporting before editing `data/notices.json`. Automated checks validate source membership, dates and stages. A person still has to confirm the meaning and approve publication.

## Impact checks in each cycle

The same bounded Codex request can select one exact passage each for scale, sensitivity, exposure, observed consequences, suppliers, geography and uncertainty. The collector checks each against the filtered source text, rejects unsupported or repeated selections and stores character offsets with a fingerprint in the private database. An open review item with changed evidence or a changed impact prompt is eligible for another pass. Parked items retain their disposition. Reuse never substitutes for reading the original source.

The queue suggests count phrases with their units and qualifiers and highlights possible negation, bounds, overlapping groups and provider links. The pattern list is intentionally limited. Verify the full passage and context. Neither lexical matches nor a model response can establish a rating, update a public record or release data.

The cycle independently invokes `node scripts/profiles.mjs` for every existing incident, even with Codex disabled or no new leads. The command recomputes the profile, checks cited URLs against the record and tests internal consistency. A mismatch or failed audit makes the run incomplete. Check the run timestamp and audit result before using an earlier CSV. Review unavailable or changed pages first, then the higher provisional ratings. Successful recalculation does not imply that all articles have been fetched again or that an editor has verified the interpretation.

## Private outputs

| File | Contents |
| --- | --- |
| `.local/impact-review.csv` | Profile review priorities and source flags for each incident. |
| `.local/impact-leads.csv` | Candidate count phrases, supporting fields, questions and gaps for screened leads. |
| `.local/worklist.csv` | Pending items, suggested next step, publisher, possible incident IDs, classification and errors. |
| `.local/coverage.csv` | Per-incident gaps. `reviewed_hosts` records substantive original evidence coded in the incident. It is separate from automated date, name and number matches. A blank figure count means the record has no impact estimate. Zero means no literal match in the checked excerpts with matching names. |
| `.local/health.json` | Allowlisted summary of checks and last successes. Contains no articles, leads or error messages. |
| `.local/notice-review.csv` | One follow-up per incident with a changed source or recent evidence gap. Confirm recipients, data fields, notification channel and timing, protective steps and help routes. |
| `.local/population-review.csv` | One line per incident with the people estimate, geography, comparison count and status, follow-up and most recent search outcome. |
| `.local/population-leads.csv` | Possible updates from other reporting, changes to cited pages, rolling headlines and targeted searches. |
| `.local/review.json` | Run details, checks, outage observations, citation metadata, unresolved changes and the review list without article excerpts. |
| `.local/cycles.jsonl` | Completed batch summaries in UTC. |
| `.local/discovery.sqlite` | Candidates, source observations, status history, filtered extracts, model evidence, latest primary checks in `revisions` and outstanding changes in `change_queue`. |

Keep all operator state out of the site, commits and contributions. A fresh installation has no private review history. Populate the index cache in bounded batches and check direct citations separately. Run the main command again to regenerate reports after standalone commands.

```sh
.local/venv/bin/python -B collectors/verify.py --fetch 50 --backfill
.local/venv/bin/python -B collectors/pipeline.py --fetch 10 --citations 20
```

The citation option checks missing entries, then revisits failed retrievals within the limit. Stop when the remaining entries require manual access. The standalone command `collectors/crosscheck.py --fetch 0` summarises existing article evidence. Do not run standalone writers concurrently with the pipeline. An unavailable page stays unverified. Do not work around access controls.

## Revisiting population figures

The scheduled collector checks every record against the same measure and geography rules as the public build. Check `run.population_audit` alongside the impact audit. Filter the private review CSV for `Compare linked sources` whenever new citations appear. Listing metadata alone cannot support a comparison. Separate `Context only` from `Figures compared`. Neither status implies independent confirmation. Read the shortlisted sources, compare publication dates and check the event, group, unit, qualifier and geographic boundary. A report reusing the same company statement can corroborate wording but cannot provide an independent count. Keep different estimates with their dates. Distinguish new events at the same organisation. The [contribution guide](../CONTRIBUTING.md) defines the six scope labels.

The operator’s two-hour Codex task uses `run.population_audit.search_next` after a successful cycle. The Python command alone creates a worklist. When available, the first slot selects the largest unresolved population among cases with the oldest search day, starting with cases never checked by the scheduled task. The second slot covers an incident without a figure. The third rotates through the least recently searched cases. Within that day it favours the largest single-source headcount. It fills any unused slots up to three. The CSV lists all unresolved populations by decreasing headcount in `geography_rank`, ranks single-source headcounts separately in `single_source_rank` and names the measured group in `population_group`. The rank uses only the population estimate. Accounts, sessions and other units cannot determine priority by people affected. Search approved publishers for later statements, original reporting, public filings or regulator findings using the public organisation, event and date. Avoid personal information. A completed search with no new evidence or a new lead waits at least seven days before the next targeted search. An inconclusive search waits at least one day. These intervals are minimums. Feed matching and notice checks continue between searches.

The `reviewed` receipt records a completed editorial update and starts the seven-day interval without creating another lead. Reserve it for evidence already incorporated in a reviewed file. Record an inconclusive check as `unavailable`. Never interpret a failed retrieval as an unchanged page.

Use one command per outcome, substituting a real ID and, for a lead, a dated source from the approved publisher list. Use a clean HTTPS article URL without a query or fragment. Record an inaccessible or inconclusive check as unavailable.

```sh
.local/venv/bin/python -B collectors/population.py SG-XXXX no-new-evidence
.local/venv/bin/python -B collectors/population.py SG-XXXX unavailable
.local/venv/bin/python -B collectors/population.py SG-XXXX lead --url "$URL" --published "$PUBLICATION_DATE"
```

The next cycle reads the private results. A candidate is a prompt for editorial review. Automation never changes the public count. Keep the previous evidence, add a citation and a sourced revision, then rerun validation before proposing an update.

A single new article can cover several incidents. Check which organisation each number belongs to. Where reporting repeats the regulator, describe the shared origin. Keep counts of different people, documents and recipients distinct. The [NTUC Income case](../data/incidents/SG-3237.json) records an unresolved difference between the PDPC summary and paragraph 1. The automated date check cannot settle such a difference.

## Checking a scheduled run

Check `run.headline_leads` for newly observed CNA and Straits Times rolling headlines. Each feed can reuse these URLs and can retain a previous publication date. Distinct titles are stored once per URL in the private `rolling` table. Find a dated original notice or a standalone report before using a lead. The Changi newsroom parser keeps the earliest dated release as the publication date, checks the newest dateline against the page date and compares all dated sections for changes.

Compare the latest completed UTC timestamp in `.local/cycles.jsonl` with `.local/review.json`. Check exit status, source failures, unverified pages, pending screening and unresolved changes before reporting a quiet cycle. A successful run can still have manual citations or previously inaccessible pages. A zero screening count means there was no new model result. There is no second scheduler in this repository.

Read `run.rechecks.changes` and `run.rechecks.unavailable` in the report. An unavailable page cannot clear a prior change. Each URL and version combination enters the private queue once. After reading an article, record a decision for the exact URL and observed fingerprint using the command below. It acquires the cycle lock and writes a dated reason for one pending version. A different version remains open. Repeated writes fail. The next cycle updates the report. For older MOE pages the checker keeps the stored document title if it still matches the HTML metadata. Changes to the extracted body and publication day are checked independently.

```sh
.local/venv/bin/python -B collectors/recheck.py "$URL" "$FINGERPRINT" --reason "$REVIEW_NOTE"
```

## Automatic scan status

The dedicated scanner runs independently of the editorial machine. Its network connection and operator session must be available for unattended collection. After saving the private queue, cycle log and health summary, the pipeline automatically sends the completion timestamp, overall success flag and each listed source’s attempt time, last success and pass flag. The Worker verifies an HMAC-SHA256 signature and checks every field against the roster in `data/health.json`. It stores only the newest result. A repeated delivery is safe. Failed source checks remain visible and keep their previous last success. A missed run cannot advance the clock.

When a verified news page gives two different publication days in Singapore time, the scanner saves both days in the private queue under **Resolve date conflict**. It withholds the page from screening and waits at least 24 hours before another attempt. A recheck keeps the earlier evidence. Check `run.article_dates` for new and unresolved conflicts. The citation audit also flags a news date that differs from a saved record. Check the original publication before correcting the date. Missing or invalid metadata, unreadable content, failed feeds and authority conflicts still affect scan health.

After correcting the cause of an incomplete signed scan, an operator on the active host can run `python3 -B collectors/scheduled.py --retry-incomplete FINISHED` with the exact UTC finish timestamp from the current private report. This starts a fresh scan for that slot, writes its own report and signs the new result. The next two-hour slot stays unchanged. Confirm the matching status receipt before repeating any action.

A news article returning HTTP 403 stays unverified. Check `run.article_access.denied_this_cycle` and `run.article_access.unresolved` in the private report. Inspect the recovery queue, citation audit and unavailable rechecks for the specific links. The fetch failure totals include blocked reads. The scanner waits at least 24 hours before retrying one of these URLs and preserves previous evidence when a recheck fails. Check the same event against an original notice or separate direct reporting. Do not work around access restrictions. A feed failure, unavailable authority notice, parser error, transport failure, failed audit or incomplete screening still affects the run. Article details and counts never enter the signed status payload.

Fresh clones have delivery disabled. For a deployment, set the route in [wrangler.jsonc](../wrangler.jsonc) and the matching HTTPS endpoint in [status_sync.py](status_sync.py). Provision a dedicated random 32-byte key encoded as hex in the Worker secret `SCAN_SIGNING_KEY` and in the operator’s ignored `.local/status-secrets.json` under the same key, with file mode 0600. Use a secret manager or the Wrangler secret prompt. Keep this key outside the static build, repository, logs and contributor workflows. Deploy the Worker with the SQLite Durable Object migration once. Status delivery needs no hosting credentials. A separate correction release uses the operator’s existing deployment access.

Check `.local/status-receipt.json` against `.local/health.json`. The completion timestamps should match and the result should be `stored` or `duplicate`. Delivery errors produce a failed receipt and a nonzero pipeline exit. After resolving a delivery problem, `.local/venv/bin/python -B collectors/status_sync.py` can retry the latest verified summary without another collection. It holds the cycle lock and checks the database against the report, log and snapshot. Reconcile a conflict against the live timestamp before retrying.

The frozen download is separate. For a new edition, `.local/venv/bin/python -B collectors/health.py` writes a verified snapshot into `data/health.json`. Review that file with the other exports and rebuild. The scan itself leaves published records and downloads untouched.

## Editorial review

Read the evidence, check Singapore relevance and distinguish incident, notice, article and regulatory dates. Look for an original notice and corrections. Established sources can disagree. Hold unresolved claims and record a reason. A separate release step can add confirmed cases and apply verified corrections. Adding a publisher requires review of its host in [publishers.json](../data/publishers.json), with separate path and parser tests if automated. See the [contribution guide](../CONTRIBUTING.md). No collection command can publish a record.

### Automatic harm review

Every full scan checks all incident assessments, including on days without new discoveries. The private `run.harm_audit` summary lists missing or stale records under `pending`, malformed assessments under `invalid` and retired IDs under `orphaned`. An evidence gap counts as reviewed. An assessment issue stays separate from the public status of the source scan. Run `node scripts/harm-audit.mjs` to repeat the read-only check.

Both release commands below review the changed records on the editorial host once the evidence checks pass. A date-only change keeps the existing groups if the source list and all other evidence match. For new or changed evidence, Codex reads the dated evidence in the register, proposes groups and checks them in a second session. That session accounts for each earlier group. The calculator uses the owner-only calibration in `.local/harm-review.json`. Codex never receives the weights. The scanner, public builds and CI need no access to them.

If either pass fails after retry or the register changes during review, the published file stays intact. Resolve the error and rerun the same release command. The reviewer reuses completed checks in `.local/harm-reviews/` only for matching inputs and method. To check a prepared edition separately, run `npm run review:harm` on the editorial host. A build or release check with unresolved assessments fails on that host. Keep the private decisions, configuration and evidence out of Git.

## Verified corrections

The collector and fast news feed only gather evidence. The operator's scheduled Codex task can separately release confirmed new cases and corrections under the [contribution rules](../CONTRIBUTING.md#release-verified-corrections). Reopen originals even when the queue suggests a matching ID. Separate organisations in roundups. Compare aliases, suppliers, services, dates and populations against existing and proposed records. Put follow-ups on the original ID. Never infer a new event from an article date or an old event from a name alone. Keep unresolved matches private. Use preliminary notices for evidenced risks while actual exposure is uncertain. Do not add those notices to the incident register. No receipt in the discovery benchmark counts as human review. Research drafts and advisories stay separate.

For each new ID, save the evidence comparison in ignored `.local/verified-release.json`. Use the full base commit and exact new edition. The following example illustrates the fields. The comparison stays private.

```json
{
  "base": "<full SHA>",
  "edition": "<new version>",
  "additions": {
    "SG-0049": {
      "singapore": "The notice covers Singapore mobile subscribers.",
      "event": "Customer support system accessed on 14 December 2026.",
      "evidence": [
        {"url": "https://myrepublic.net/sg/disclosure-cybersecurity-attack-and-data-breach/", "origin": "MyRepublic statement"}
      ],
      "compared": {
        "SG-2022": "The 2021 case concerned document storage. The December event affected support records."
      }
    }
  }
}
```

Record the actual origin behind each cited URL. Copies of one release share an origin. Include a direct confirmation or two independent original reports. Describe every relevant overlap, including other additions with a shared service provider, alias or source. A repeat organisation with overlapping or unknown event dates or a reused source needs human review. A different date alone cannot establish a new event. Include cited guidance in `data/notices.json` for each new listing. The check compares the supplied facts and cannot verify the underlying sources.

1. Start on a clean main branch synchronised with the remote. Record the base SHA and check the live edition. If a prior release is partially complete, reconcile its commit, archive and live exports before doing new work. Protect unrelated edits. Skip release work if there are no verified changes.
2. After preparing the new edition and a regression test, run `node scripts/review.mjs BASE_SHA --verified-release` with the full base SHA. Use `--corrections-only` for a narrower review without additions or supporting files. Check the changed IDs, claims, source dates, ratings and listing buckets. Inspect the generated exports after `npm run build`. Freeze the checked files with `npm run freeze` and rebuild to include both new archives.
3. Run the offline Python tests, `npm test`, `npm run check`, `npm run check:hosted` and `npm run check:mobile`. Inspect affected records and citation links. Stage only the reviewed records, supporting notices, new publisher hosts and icons, release metadata, updated `data/harm-scores.json`, both new archives in `data/editions/` and `data/assessment-editions/`, and the accounting test. Repeat the comparison and check the staged diff and base before pushing. Never stage the queue, logs, evidence copies or secrets.
4. Publish using the existing authorised GitHub and Cloudflare targets. Confirm the remote SHA and production edition, then compare the live manifest, incident export and corrected record endpoints with the approved build. Run `npm run check:live`. Report scanner health separately from any deployment discrepancy. Retain a private release receipt. No external messages.

## Review a historical batch with Codex

The optional [historical review](enrich.py) runs separately from scheduled collection. Prepare only public evidence from a listed source for that incident. Store a JSON array of documents in `.local/enrichment/input/SG-1234.json`, using the corresponding incident ID as the filename. Each document has a listed `url`, the original `asset` URL, a `kind` such as `PDPC decision` or `Reporting excerpt`, a `text` field with whitespace normalised to single spaces and a `text_hash` containing the lowercase SHA-256 hex digest of that UTF-8 text. Keep private material, personal identifiers, breach samples and credentials out of the inputs. Use the publisher’s own document where available. Label excerpts from original reporting separately.

```sh
.local/venv/bin/python -B collectors/enrich.py --limit 10
```

Each invocation checks up to 12 changed records with the configured CLI. It selects up to 4,500 characters per incident and filters common identifiers before screening. It does not retrieve new documents. Repeat until the command reports zero reviewed. The fingerprint includes the prompt, schema, record context and document references. Results under `.local/enrichment/results` retain source pointers and character offsets. No public record is written. The checks catch missing references and invalid passage numbers. They cannot establish that a passage supports a model interpretation.

Check the original text, including surrounding paragraphs, before editing any record. Distinguish a loss of service from evidence of disclosure, a reported number at risk from confirmed access and a specific subgroup from the whole population. Preserve other units and uncertain estimates. Record each accepted change with its cited reason. Review differences against the previous release and run the register checks before building. The scheduled audit recomputes the resulting profiles. Neither model screening nor the audit provides independent editorial approval.

## Private early discovery

The production Worker polls a fixed set of news endpoints every 15 minutes. It stores at most 300 matching URLs, headline fingerprints and observation times for up to 14 days in a separate Durable Object. The inbox never follows article links, redirects or external webhook destinations. A feed hit is a research lead. Only the full verification cycle updates the public scanner.

On the next two-hour cycle the existing operator signing file permits a timestamped, domain-separated POST to the private inbox. The reconciler checks hosts and paths again and skips approved records. A failed inbox check leaves the normal source checks running. Inspect `run.early_news` for lost coverage, delayed polling, rejected links and changed headlines. Review changes against the original article. Status delivery and incident publication remain separate. Fresh clones without operator credentials work without the supplemental inbox.

### Quarterly drafts

On the first run after a calendar quarter closes in Singapore, the existing collector checks the cutoff in `data/release.json`. A closed quarter waits for a frozen edition covering its last day. Run `node scripts/quarterly.mjs` to retry. The collector writes only to `.local/quarterly/<quarter>/<edition>.{csv,json}`. A newer eligible edition can create a new draft. A failure is recorded in `run.quarterly_error` and leaves collection running.

Review each source, both date groups, previously disclosed cases and missing dates. Confirm the narrative and example against the same saved edition. After editorial approval, add the quarter to `data/briefs.json`, newest first. Keep existing entries pinned. For a reviewed correction, retain the earlier edition in the entry’s `previous` list with an explanatory `note`. The build preserves each earlier CSV. Build, run the checks and use `python3 scripts/check_brief.py dist/reports/2026-q3.csv` with the new filename. Drafts and private sample articles are never inputs to the public build.

### Incident reconstruction at editorial intake

For each accepted incident or revised record, follow the [reconstruction checklist](../REVIEWING.md#reconstruct-a-new-or-revised-incident) before building. Run `npm run review:context -- .local/context-YYYY-MM-DD.csv` with a new filename. Complete the [external source check](../REVIEWING.md#check-beyond-the-existing-sources) in the private queue for every new or revised case. Recheck the full decision, statement or original report behind every new fact. Collector results are leads. The collection schedule and publishing permissions are unchanged.

The editorial queue shows account length, existing headings and topics to check. Use these to guide a second read of the source. Reconstruct what raised the alarm, what evidence changed the initial account, what the organisation did and which conclusions remain uncertain. A longer investigation starts with a specific `heading` on the first fact. Add headings at later turning points and keep the paragraphs in reading order. Preserve a listed source URL and a precise locator for each paragraph. Leave unsupported points out.

## Immediate verification

The scanner checks the signed 15-minute Cloudflare inbox every minute. A fresh or revised article can trigger a comparison with coverage seen in the last 48 hours. Separate feeds from one publisher count once. Identical article bodies cannot corroborate one another. The trigger opens a private review. It never changes the public scanner time, the full collector’s cursor or its SQLite database.

The scanner host runs `python3 -B collectors/rapid.py`. The editorial host runs `python3 -B collectors/rapid_release.py` separately. These are operator commands. The latter can publish to production and requires the existing pinned scanner connection, owner-only calibration, authenticated deployment tools and the SafeSG operator configuration. The two-hour pipeline and editorial review continue independently, including single-source cases.

An editor checks the original articles again. The expedited route requires two independent original reports with attributed confirmation, grounded passages, a dated Singapore link and a clear event match. A separate review checks the draft against those sources. A repeated announcement, an ambiguous match or a change to established harm findings stays with regular review. A follow-up can only append to the same ID. The release checks the exported register against its base, reruns harm and browser checks and verifies live exports before updating the scanner.

Inspect private scanner files under `.local/rapid/` and editorial receipts under `.local/rapid-release/`. A pending `in-flight.json` blocks new promotions. Reconcile the exact commit, remote branch, deployed manifest and scanner version before resuming an interrupted publication. Never publish these files or article excerpts.

### Official feeds on Cloudflare

The 15-minute private inbox also checks the public MDDI, MOH, MOE, HSA, CSA, IMDA and PDPC sitemaps and the SPF news page. Only links on the fixed hosts and announcement paths are eligible. A sitemap entry is a lead. Verify the underlying statement before using any date or count. Authority leads enter the full review queue and stay out of the independent news benchmark and rapid publisher count. The version 3 inbox also adds The Straits Times Business and The Business Times Technology. Older clients receive the source roster they understand. The independent comparison keeps its original six publishers and distinguishes filtered from unobserved URLs by host. Screening delay measures time from intake to first screening for articles with both receipts. Publication dates alone cannot establish minute-level discovery time.

A blocked or moved article cannot count towards corroboration. With two other readable and distinct sources, the rapid reviewer can still assess the report. Identity checks include all original links. A conflicting publication day or a change to either selected source still prevents automatic publication. Review fixed, same-publisher URL changes before adding them to ARTICLE_MOVES.

Cloudflare keeps collecting during a scanner interruption. Its queue retains up to 300 links for 14 days with first-seen and changed times. Review overflow, failures and changed links after recovery. Never advance the full-scan timestamp based on a successful inbox poll.

### Recovery

When delivery fails, the next quarter-hour tick retries the same signed snapshot. After a failed source check has been delivered, the scheduler can retry collection once per two-hour slot, at least ten minutes later. Both reports remain archived. A successful run, an editorial question or a failed status delivery alone cannot start this retry.

On macOS, if ordinary outbound HTTPS allocation fails and a local bind confirms port exhaustion, the collector can try up to twelve unoccupied source ports in 43700–43955. This applies only to SafeSG requests. It does not open a listener, change the OS port range or change TLS verification. Each subsequent connection starts with normal allocation. This is temporary continuity during a host incident. Restore the host during a maintenance window.

## Automatic recovery

Cloudflare checks the publisher news indexes for CNA, ST, BT and Zaobao hourly, compares the PDPC enforcement list with its previous successful snapshot, and checks Singapore outage signals from Honk, Cloudflare and Google Cloud every 15 minutes. A separate Worker keeps recovery metadata for 14 days after last observation, with a 1,200-entry limit and an overflow flag. News indexes only cover the recent period each publisher makes available. A failed source is retried at the next quarter hour.

Every full cycle reads these private receipts independently of the live inbox. See the recovery section of the early news report and the recovery_receipts table. Changed or repeated receipts keep earlier review decisions intact. Provider outages stay in signals. No archive entry can mark a live check healthy, establish a disclosure date, publish an incident or send an alert. Keep gaps open for reconciliation if either channel is unavailable, delayed or overflowing.

A separate Cloudflare check reads the signed full-cycle status every 15 minutes. Two consecutive failed or missing two-hour slots trigger a private health flag. Missing receipts have a 15-minute grace period. Retries in the same slot count once. A successful full cycle clears the current flag and preserves the transition history.

### Original notices and discovery times

The two-hour scan also reads five company announcement pages and four specific
customer notices. It follows restricted same-site paths only. The issuer's copy
of an SGX filing and the exchange copy are one account. Use the filing reference
to check the original and its attachments. The issuer list is selective. Continue
searching SGX announcements for other companies.

Inspect `run.issuer_review` in the private review file for new or changed URLs
and errors. These leads stay out of the public timeline and the independent
media sample. Content changes warrant comparison with earlier versions.
First observation and publication are separate dates.

The private `run.timing` list covers disclosures in the past 90 calendar days.
It uses observed links among the cited sources published on the disclosure
day. A model screen and a completed editorial decision are different milestones.
The first public index check gives an upper bound from the sampled observation,
including at most the observed check interval when scans run normally. A late
baseline, outage or incomplete source history can make this interval much longer.
Missing or reversed times remain blank. Only timed disclosures have hour-level
lags. Rapid reviews also record signal creation, clearance and a successful site
check in their own private timing file. Never compare these intervals as if
they measured national reporting speed.

### Editorial delivery

The signed receipt covers source checks. The publisher's independent health job uses
`coverage_queue.py` to compare fresh reports, revisions and first-party changes
with the live edition and ticker. It keeps private decisions keyed by source URL
and content version. It includes context labels and recent discoveries with old
publication dates. It replays intervening scan snapshots after downtime and checks
the fixed notice pages every 15 minutes. A changed notice can trigger a desk
review between regular slots.

The desk receives `.local/coverage-inbox.json` and records a reason for each key
in `.local/coverage-decisions.json`. A publish decision needs the event date,
type and incident ID or source URL. The host rechecks delivery during the three
Singapore dates. It flags missing events even when every feed responded. A hold
returns for review after two hours. The desk can publish a sourced preliminary
notice or follow-up directly using `preliminary: true`, `incident: null` and a
dated original source supported by `scripts/guidance.mjs`. Distinguish people
with details on file from confirmed impacts. Keep unsupported claims private.
Record a publish decision for the exact URL, date and Preliminary type. An old
approval request re-enters the inbox on the next pass. Agency advice and
preliminary notices can each ship independently of a breach. The desk hands
off the reviewed candidate for mandatory desktop and mobile checks on the
publisher host before deployment. Monitor overdue decisions, issuer errors and delivery
gaps in publisher health. Keep the ledger and source metadata off the public site.
