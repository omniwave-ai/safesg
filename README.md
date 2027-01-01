# SafeSG

SafeSG is an open-source register of publicly documented data breaches connected to Singapore. Our aim is to help people understand what happened and what they can do, help journalists check a claim against its source and give researchers data they can reproduce and improve.

- [Check a report](https://breaches.01-digital.com/newsroom) · Find the original evidence and cite a saved version of an incident.
- [Use the data](https://breaches.01-digital.com/research) · Get Excel, CSV, Python and R files, [API examples and field definitions](RESEARCH.md), or the [quarterly replication ZIP](https://breaches.01-digital.com/reports/2026-q3.zip).
- [SafeSG Quarterly](https://breaches.01-digital.com/quarterly) · Request the free email edition or [follow the newsletter by RSS](https://breaches.01-digital.com/quarterly.xml).
- [Contribute a source](https://breaches.01-digital.com/contribute) · Try one of five starter tasks. No code or GitHub account required. Read [how to contribute](CONTRIBUTING.md) or [review a finding](REVIEWING.md).
- [Read the methodology](https://breaches.01-digital.com/methodology) · Check how dates, reported figures, updates and conflicts are handled.

[Open SafeSG](https://breaches.01-digital.com/) · [Explore the data](https://breaches.01-digital.com/data) · [Current edition and checksums](https://breaches.01-digital.com/manifest.json) · [Edition history](https://breaches.01-digital.com/releases)

Coverage is selective. This independent project has no government affiliation. No independent review of the full register has been completed. Original data and writing are [CC BY 4.0](LICENSE-DATA.md), and original code is [MIT](LICENSE). Third-party sources and logos retain their own terms.

[Latest public disclosures (RSS)](https://breaches.01-digital.com/disclosures.xml) · [Updates and corrections (RSS)](https://breaches.01-digital.com/updates.xml) · [Notices and advice](https://breaches.01-digital.com/notices) · [Breach guide](https://breaches.01-digital.com/guide) · [Sitemap](https://breaches.01-digital.com/sitemap.xml)

<details>
<summary>Selected changes from earlier editions</summary>

Edition 2026-12-16.11 adds 17 supporting dates and four previously unknown counts across 23 revised records. [Tripartite Alliance](data/incidents/SG-3280.json) dated the infection to 14 February 2020. The [Geodis record](data/incidents/SG-3332.json) distinguishes access to a server from later access to files. The [Matthew Chiong Partnership emails](data/incidents/SG-5142.json) affected the same two clients and included identity and mortgage details. Its provisional rating is now High. Public listing dates and the 16 December coverage cutoff are unchanged.

Edition 2026-12-16.10 dates [CH Offshore](data/incidents/SG-5183.json) to its 13 May 2024 filing and [Widex Singapore](data/incidents/SG-3408.json) to the group’s 10 September 2024 announcement. It adds 11 supporting dates and corrects the summary for [Tanah Merah Country Club](data/incidents/SG-3165.json). The register contains 405 incidents through 16 December, including 128 with a known public disclosure date.

Edition 2026-12-16.9 moves [Chicha San Chen](data/incidents/SG-2029.json) to 19 June 2024 using YKGI’s first SGX announcement. The vendor reported 247,185 pieces of personal data. The number of people remains unknown. This edition also adds 30 supporting dates, corrects the [MINDEF count](data/incidents/SG-2004.json) to 854 personnel and records [467 email addresses](data/incidents/SG-0024.json) on a National Cancer Centre mailing. The coverage cutoff remains 16 December.

Edition 2026-12-16.8 retains the 16 December coverage cutoff. It adds or corrects 25 dates and clarifies eight population figures. The [GlobalSign.in decision](data/incidents/SG-5163.json) gives conflicting totals for email addresses. The [Funding Societies record](data/incidents/SG-3096.json) distinguishes confirmed access from the larger population at risk. [Compare editions](https://breaches.01-digital.com/releases) to check a change.

Edition 2026-12-16.7 corrected the GrabCar customer count and 101 dates. The [July–September 2026 brief](https://breaches.01-digital.com/reports/2026-q3) remains pinned to this edition. The latest register dates the Bee Cheng Hiang incident to April, before the quarter in which its undertaking was published.

Edition 2026-12-16.6 adds 30 dates from PDPC documents and contemporary reporting across 22 records. These establish four incident starts, seven detections, four notifications to affected people and 15 notifications to the PDPC. No listing dates changed. [Alliance Medinet](data/incidents/SG-0022.json) includes the 11 December filing as a follow-up to the October incident.

Edition 2026-12-16.5 adds the Ministry of Health’s [clarification about the Academy of Medicine Singapore incident](data/incidents/SG-5166.json) and the PDPC’s dates for detection and regulatory notification.

Edition 2026-12-16.4 adds 24 historical dates from the original PDPC decisions and undertakings. These are four incident starts, seven detection dates and 13 notifications to the PDPC. They leave the 123 known public disclosures unchanged.

The 16 December edition includes a [Secura Group supplier filing](data/incidents/SG-0047.json), separate [Parking.sg session and vehicle counts](data/incidents/SG-0001.json) and a November 2024 public notice for the [Singapore Teachers’ Co-operative](data/incidents/SG-3389.json). It also adds [Swee Lee](data/incidents/SG-0045.json) and [Chan Brothers](data/incidents/SG-0046.json). CNA reported that data was extracted from a booking service used by both travel brands. The estimate of 80,000 covers both brands together. The number of Singapore residents remains unknown. [COURTS](data/incidents/SG-0032.json) published its own statement on the PDPC publication date, 26 October 2026. It confirmed disruption and reported no evidence of data extraction. Earlier sources moved [SAFRA](data/incidents/SG-5248.json) and [Alexandra Central Mall](data/incidents/SG-3154.json) to their public disclosure dates. Both retain their PDPC dates.

</details>

## Why did 11 incidents appear in one quarter?

Only five of the 11 listings in [SafeSG’s July–September 2026 brief](https://breaches.01-digital.com/reports/2026-q3) used a public disclosure date. The other six used the date Singapore’s Personal Data Protection Commission (PDPC) published a document. In all six cases the commission had been notified before July. The quarter tells you when the records appear on the timeline. It cannot tell you how many breaches happened in those three months.

From a repository checkout, run this [Python example](examples/q3_dates.py) with Python 3.9 or later. It works offline with the standard library and requires no site build.

```sh
python3 examples/q3_dates.py
```

You can also [walk through the calculation in Jupyter](examples/q3_dates.ipynb). The example checks the incident file against the [archived edition](data/editions/2026-12-16.7.json.gz) manifest and prints the 11 IDs, dates, date basis and known PDPC notification dates as CSV. Compare the rows with the [brief CSV](https://breaches.01-digital.com/reports/2026-q3.csv) where `in_timeline` is true. [Report a discrepancy](CONTRIBUTING.md) with the ID, edition and source.

### Cite this example

SafeSG contributors, Singapore breach register, [edition 2026-12-16.7](https://breaches.01-digital.com/releases/2026-12-16.7/manifest.json), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Selection and calculation for July–September 2026 by public disclosure date, or principal PDPC publication date where disclosure was unknown.

For your own analysis, use the [citation metadata](CITATION.cff) and [attribution guide](LICENSE-DATA.md). Replace the edition, filters and calculation with your own.

## Run locally

Use Node 22 and npm. No credentials are needed.

```sh
npm ci
npm test
npm run build
```

Open `dist/offline.html` for the self-contained edition or serve only the generated directory with `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist`. The hosted entry includes the latest four weeks of static links, up to 25 entries. The separate `read.html` register includes every incident and remains readable if scripts fail. Keep the full directory together for individual static evidence pages and historical downloads. The output includes JSON, flattened CSV, two RSS feeds, a schema and SHA-256 checksums. The disclosure feed links to original sources. The updates feed links to the incident and its supporting evidence. An item without a known publication time has no RSS pubDate.

On the public site a Cloudflare Worker serves `/releases/{edition}/incidents/{id}` and the corresponding `.json` from an index compiled from verified archives. A local static server cannot resolve those routes. For a static copy, open `releases/{edition}/incidents.json` and find the incident ID in `records`.

For browser checks run `npm run check` with Chrome, or install Playwright Chromium and run `BROWSER_CHANNEL=chromium npm run check`. The tests cover six viewport widths, keyboard and pointer selections, search, date windows, links to sources, hash-based navigation, offline use and file equality. The frontend uses vanilla JavaScript, Motion mini, local Inter and JetBrains Mono, and build-time SVGs. See dist/THIRD-PARTY.txt after building.

For touch checks, install Playwright WebKit with `node_modules/.bin/playwright install webkit` alongside Chrome, then run `npm run check:mobile` after building. Set `BROWSER_CHANNEL=chromium` to use Playwright Chromium instead of Chrome. The tests emulate small phones and landscape orientation. They exercise recent updates, date selection, the calendar, and the Open Data column picker, including returning to a field after inspecting an incident.

Run `npm run check:hosted` after building to exercise a simulated web origin, the compressed size budget, slow and failed requests, pinned downloads and deep history restoration. The hosted site embeds a compact search index. It loads reviewed logos from local files, requests individual evidence on demand, and checks the edition before displaying it. Larger views reuse complete release files. The Timeline and PDPC index render 25 results at a time. Search, charts, sorting and totals always cover the full selection.

After deployment, `npm run check:live` checks the public register, static evidence, API, scanner freshness and export checksums. Set `SAFESG_PREVIEW` to a trusted preview base URL ending in a slash for a local test. Operators can run `npm run check:live -- --monitor` to keep the latest result in ignored `.local/site-check.json` and distinguish repeated failures across scans. The command returns a nonzero exit on a failed check and never sends notifications.

## Find an incident or check a message

The homepage ticker shows first disclosures, sourced follow-ups, PDPC publications and current public advisories from today and the previous two Singapore dates. A later development has its own date. Edits and scheduled notifications do not renew a disclosure. The ticker rotates every eight seconds, pauses on hover or keyboard focus and starts paused for reduced motion. Follow-ups keeps the full archive searchable. Offline copies use the edition date.

Search the [timeline](https://breaches.01-digital.com/index.html) by company, product or related name. **All incidents** shows each incident once, using its public disclosure date when known and its principal PDPC publication date otherwise. The chart shows how many records use each date. A search can lead to earlier dates or matches under another date. The default order is newest first. Latest activity compares the listing date with any later dated update, while the chart keeps its original date axis. Most people compares reported headcounts across locations and leaves incidents with only sessions, accounts or other units unranked.

Use the date filter beside search or open **More filters** on mobile. Choose **Disclosures** for public reporting, **PDPC dates** for regulatory publication dates, including incidents disclosed earlier, or **Incident dates** for documented occurrence dates. Changing the date filter keeps your time range. Choose **All** to see annual bars. Select a bar to review that period, then select it again or clear the date to return to the full range. On Patterns, a bar opens the matching timeline. Patterns defaults to disclosures and compares only one type of date at a time. Date coverage above the search follows the selected sector. The chart reflects the selected filters.

Use **Cite this incident** under the evidence on any incident to copy its ID, edition and permanent URL. The edition JSON preserves the original account even if the current record changes. The methodology explains the evidence labels, assisted review, limits and corrections.

The [notice comparison](https://breaches.01-digital.com/notices.html) covers the last four weeks (28 Singapore calendar days) of public disclosures. Open each question for the evidence. The denominator is the number reviewed, shown beside total coverage. A missing answer can reflect limited reporting. The calendar gap uses the earliest documented individual notification, including a documented first group. An undated confirmation, planned contact, app check or regulator report cannot establish that date.

Each incident has a short reader section, including loss-of-access cases. The linked incident advice and general precautions are labelled separately. See [CSA’s breach guidance](https://www.csa.gov.sg/alerts-and-advisories/advisories/ad-2020-009/), [ScamShield’s helpline](https://www.scamshield.gov.sg/check-for-scams/scamshield-helpline/) and [bank contacts](https://www.scamshield.gov.sg/bank-s-anti-scam-hotline/). For optional email subscriptions, see the [alerts documentation](ALERTS.md).

Website and app icons in `src/brands.json` have exact organisation matches, embedded image bytes and source URLs. They remain third-party marks outside the open licences. Where a verified mark is unavailable the site uses initials. The release checks require a documented review and the reader performs no external icon lookups. Review permission and attribution before publication.

## Reproduce a finding

[Organisation histories](https://breaches.01-digital.com/#organisations) group records by the primary organisation. Edition 2026-12-16.6 has 374 histories, including 25 covering multiple incidents. Searching a provider or a related name shows which incident matched. The count covers the whole organisation. A mention in another history does not add to that count. For example, [Chan Brothers Travel](https://breaches.01-digital.com/organisations/chan-brothers-travel) has separate records from 2019 and 2026.

Choose **Chart CSV** on [Patterns](https://breaches.01-digital.com/patterns) to download the selected periods, including zero counts, with the date basis, filters, incident IDs and edition. For PDPC dates, the download counts distinct principal publication URLs separately from incident IDs. The dated and full register totals give context for each selection.

[Compare editions](https://breaches.01-digital.com/releases) shows the net changes between two saved datasets. Each shared ID counts once. A move to an earlier listing year means the year changed between the two snapshots. The CSV preserves both dates and their basis. Incident links open the current account. Download either edition for its historical wording. The comparison index and the updates feed are regenerated from saved editions and are separate from the original checksums.

### Reproduce a quarterly brief

The [July–September 2026 brief](https://breaches.01-digital.com/reports/2026-q3) and [CSV](https://breaches.01-digital.com/reports/2026-q3.csv) use one saved edition. Count unique IDs where `in_timeline` is true, then group by month of `listed` and by `listed_by`. Count distinct `pdpc_source` links where `in_publications` is true to count regulatory publications. An incident disclosed in an earlier quarter can appear in the file solely because of a later publication. A missing start date stays blank.

After building, run `python3 scripts/check_brief.py dist/reports/2026-q3.csv` to recalculate the figures directly from the frozen JSON. With downloaded files, put the edition JSON and manifest in the same directory and run `python3 scripts/check_brief.py 2026-q3.csv --edition-dir path/to/edition`. The check uses only the Python standard library. It verifies the source checksum, dates, links, IDs and totals without using the site’s generator.

## Explore or cite a selection

Open [Open data](https://breaches.01-digital.com/data.html). The table lists each incident once using the public disclosure date where available and the principal regulatory publication date otherwise. The year filter uses that same listed date. “Has disclosure” includes cases with both dates. “PDPC only” excludes them. To find all incidents linked to a regulatory publication in a given year, choose **PDPC dates** on the timeline.

Search and filter the table, choose columns, and sort by a header. The CSV includes every matching row in that order. It keeps stable IDs as well as date basis, people-count qualifiers and population scope where relevant. Full files below the table are unchanged by filters. The field guide describes 17 fields and recalculates coverage. History lists selected evidence-backed revisions. Use the citation with its edition number. The local copy action shares only a hash fragment to append to the same file. A hosted copy shares its URL.

## Releases and the read-only API

[Saved editions](https://breaches.01-digital.com/releases.html) lists the original exports from each archived build. Each directory under `dist/releases/<edition>/` preserves that edition’s public files, manifest and relative URLs. Early editions contain a record later merged into SG-0038. Use `releases/index.json` to compare versions. Verify each downloaded file against its own manifest before analysis. These are editorial snapshots. A deployment still needs to keep the versioned paths available.

[Organisation histories](https://breaches.01-digital.com/organisations.html) group exact names, newest listing first. Each incident links to its sources. A shared service, brand or address alone cannot establish common ownership. Do not sum affected populations. [Contributor tasks](https://breaches.01-digital.com/worklists.html) shows the public evidence gaps. Select a question and download a CSV of all matches or prepare a correction for one record. Different questions may apply to one incident.

The [API guide](https://breaches.01-digital.com/api.html) includes a working browser example. Serve `dist` as described above for HTTP access. Keep `api/` and `releases/` beside the HTML pages when copying the site. Each web page embeds the current register and local artwork. Earlier editions and API responses are separate files. Use the complete site ZIP for those links.

| Relative path | Content |
|---|---|
| `api/v1/index.json` | Edition, resource paths, coverage and retired IDs |
| `api/v1/incidents.json` | Latest summaries and links to full records |
| `api/v1/incidents/SG-0001.json` | Full record under `record`, or a redirect description under `merged` for retired IDs |
| `api/v1/organisations.json` | Exact organisation names and their incident IDs |
| `api/v1/worklists.json` | Public tasks, eligibility guidance and IDs |
| `releases/index.json` | Versioned data paths relative to the site root, record counts, changes and manifest hashes |

These endpoints are static GET resources. Filter locally and follow the paths in each index. There is no submission service, authentication layer or live collector connection. The archive is versioned independently of the API format.


## Explore scope and impact

Open [Impact](https://breaches.01-digital.com/impact.html) after building. The combined view counts each stable ID once. The matrix cross-tabulates the reported population and potential harm to one person. It includes unknowns. Select a cell or bar to read the incidents in reverse date order. The disclosure and PDPC filters use their own dates. In the combined view a disclosure date takes precedence, then the PDPC publication date. Select a gap in the coverage chart to find records that would benefit from a new public source.

The [SafeSG harm score](https://breaches.01-digital.com/methodology/personal-harm) describes the potential consequences for one person. The method considers sensitivity and misuse, identification, exposure and recovery. Group size is separate. Reported consequences need their own evidence. An incident with multiple groups appears once in the matrix, with a breakdown on its incident page.

Download the group scores in [CSV](https://breaches.01-digital.com/harm.csv) or [JSON](https://breaches.01-digital.com/api/v2/harm.json). Join by incident ID and edition. Keep the group name and method version when citing a score. A blank or null score has a reason. The [original incident ratings](src/impact.js) remain in v1 data and earlier editions for compatibility.

From edition 2026-12-19.8, each [saved incident](https://breaches.01-digital.com/releases/2026-12-19.8/incidents/SG-0050) and its [JSON](https://breaches.01-digital.com/releases/2026-12-19.8/incidents/SG-0050.json) preserve the harm assessment available for that edition. The `assessment` object gives the edition compilation date, method version and groups, including source URLs. An empty group list means no assessment was published for that record. Earlier editions omit this object. In `releases/<edition>/`, the separate `harm-manifest.json` records checksums for `harm.csv`, `harm.json` and the original edition manifest.

The [published assessments](data/harm-scores.json) contain group descriptions, scores or reasons for a gap, and zero-based positions in the incident’s source list. The [build](scripts/harm-scores.mjs) checks the method version and a SHA-256 fingerprint of each record against the current edition. SafeSG reviews new and amended records before publication. Each group gets a score or a source-backed explanation of what remains unknown. See [how to check an assessment](REVIEWING.md).

### Which people does the figure cover?

The [geography chart](https://breaches.01-digital.com/impact.html#impact?section=geography) has two views. Each counts incidents once. The people view uses an affected population estimate, which can describe a subgroup. The reported figures view uses the headline measure where possible and can include records or accounts. A Singapore service can have users abroad. A Singapore group must have explicit geographic evidence. Neither category by itself establishes citizenship.

| Coverage in the cited source | People view | Reported figures view |
| --- | ---: | ---: |
| Explicit Singapore group | 6 | 9 |
| Singapore service or programme | 97 | 123 |
| Regional | 3 | 4 |
| Global | 1 | 2 |
| Multiple markets with unclear extent | 2 | 3 |
| Location unspecified | 131 | 211 |
| Only other measures or bounds | 112 | — |
| No usable figure found | 53 | 53 |
| All incidents | 405 | 405 |

The summary groups regional, global and other cross-border counts under **Across markets**. Use **Show full breakdown** to see them separately. Select a bar and choose **Most people affected** to rank the named groups by headcount. The list rounds larger numbers to three significant figures. Open a record for its source amount and any local subsets. [Largest counts with location unspecified](https://breaches.01-digital.com/impact.html#impact?pick=gUnlocated&sort=largest)

A second review covered 149 populations with an unspecified location and 151 records with a single source. The lists shared 129 records. Across the 171 IDs, we added 32 public source URLs and established eight more disclosure dates. We linked 19 more groups to a Singapore service. The evidence does not establish their residence. For example, [Fullerton Health](data/incidents/SG-2023.json) explicitly limited the affected service to Singapore. [ShopBack](data/incidents/SG-5198.json) issued notices in several countries without reporting how many users came from each. The ranked view distinguishes records lost to disruption from confirmed copying.

We identified one duplicate. The [Riverfront Residences email](data/incidents/SG-0038.json) appears in two decisions about different parties. The public JSON lists the old ID, UUID and replacement under `merges`. The [original file](data/merged/SG-5510.json) remains available for audit. Open an old incident link to reach the surviving record. The [contribution page](https://breaches.01-digital.com/#contribute) lists the largest single-source populations across the register.

A wider figure can include a Singapore subset. For [Love, Bonito in 2019](data/incidents/SG-3225.json), the company reported 4,474 people in Singapore within 5,561 customers overall. The wider population determines the chart category. Use the local figures list to find the subset. Never add the two. Compare the scope, date, unit and qualifier on each source before reusing an estimate. A repeated statement may have only one origin. The collector revisits gaps and flags possible updates privately.

## Read the numbers

Editions 2026-12-14.14 and 2026-12-14.15 add earlier public dates to 25 existing incidents, including the [Sentinel Chain registration incident](data/incidents/SG-3104.json). The PDPC publication date remains available for each. For example, [CASE’s June release](data/incidents/SG-6147.json) appeared on 23 June 2023 and dates its public warning to 22 June. For [ASA Holidays](data/incidents/SG-0040.json), the first public report described an allegation. The PDPC established the extent of the breach later. In edition 2026-12-16.6, 282 incidents still use the PDPC publication date in the combined timeline.

Public disclosures and regulatory publications can describe the same incident. In [edition 2026-12-16.14](https://breaches.01-digital.com/releases/2026-12-16.14/manifest.json), 129 incidents have a public disclosure date and 348 have a PDPC publication date. The two groups overlap on 72 IDs, giving 405 distinct incidents. The remaining 276 listings rely on PDPC dates. One publication can cover several incidents. Count a shared penalty only once.

The [contributor worklists](https://breaches.01-digital.com/worklists) show where the register lacks original public notices or other evidence. These gaps differ from PDPC publications that have no linked incident. Unknown means the available evidence was insufficient. Local assessments remain provisional.

An incident qualifies when a source establishes a connection to Singapore. A multi-market disclosure can qualify even if the publisher gives no Singapore breakdown. Use the geographic scope on each figure. On the timeline, search for an organisation and follow **Show all dates** to find earlier matches while retaining other filters.

The current day includes only reports checked by compilation time. All timeline views close on `release.through`. Dated follow-ups to existing records may be included up to `release.updates_through`, no later than compilation. The register links to those extra updates separately. For example, Changi Airport Group updated its 10 December notice on 15 December. The incident remains on 10 December and contributes a single disclosure.

The 7-day, 4-week, 90-day and 365-day ranges end on the last complete Singapore calendar day of the edition. All covers the full register. Periods include both end dates. The data is intentionally frozen so a reader opening the same release later can reproduce the counts. The compact chart uses daily, weekly, monthly and annual buckets depending on range. Pattern totals use only matching incidents. Overlapping data types can add up to more than the incident count. Sectors are editorial classifications of the principal service or operator, with no denominator for measuring risk. Coverage is concentrated in late 2026. Select All to explore the historical years. Counts reflect coverage in this snapshot and cannot establish a national trend.

The accounting rules and contribution workflow are in [CONTRIBUTING.md](CONTRIBUTING.md). SafeSG draws on [VERIS](https://verisframework.org/veris-overview.html) and the [VERIS Community Database](https://github.com/vz-risk/VCDB). The local schema is not a VERIS export.

## Trace a figure or reproduce a chart

Open [Patterns](https://breaches.01-digital.com/#patterns?days=0) to change the date pair and expand a bar. Each group lists organisations by the later date in the pair, newest first. Ties use the more recent start date, then the stable ID. The effects chart uses the selected timeline date. Under Sources, each publisher lists its most recently dated reports first. In this edition, 32 of 116 disclosures have both a detection date and a public date. The median is seven Singapore calendar days. Collection is selective and delays are unknown for the other 84. The sample cannot establish a national average or regulatory compliance.

| File in dist | Interpretation |
| --- | --- |
| incidents.json and incidents.csv | One row or object per incident. Full JSON preserves groups, changes and source scope. |
| impact.csv | One row per incident with a population basis, original count and unit, scope, groups, principal effect, confidence, rationale, possible and documented consequences, provider links, source URLs and review status. Use JSON for separate subgroups. |
| geography.csv | Each measure, its role and scope, citation, comparison notes and research priority. Both impact and geography exports also include the summary category, named population where available and the people source. An empty measure preserves incidents with no usable figure. Count distinct IDs. The rows can overlap. |
| evidence.csv | One field reference per line. Where only a page update is dated, the CSV fills `source_updated` and leaves `source_published` blank. The same cited page may support several facts. Assessment fields reflect editorial interpretation. A citation is a path to check a claim. |
| intervals.csv | Each measured pair with both sources and the difference between calendar dates. Missing or reversed dates are excluded. Filter by interval and the relevant register IDs to reproduce a chart. |
| revisions.csv | Selected editorial changes since edition 2026-12-14.4. The initial assessment backfill and citation migration are release-wide changes. |
| notices.json | One entry per ID with the date and source when established, optional editorial review and general precautions. Null denotes missing evidence. |
| health.json | A dated summary of publisher and service checks. The build reads an approved snapshot and never loads the private database. |

The [source index](https://breaches.01-digital.com/#sources) and footer use the [latest scan](https://breaches.01-digital.com/status.json). Scanner online means a scan ran within eight hours and all expected source checks passed. The footer shows Some sources unavailable if a check failed or was missed, and Scan delayed after two missed intervals. The source index and operator monitor flag incomplete verification separately. Each bar represents a source check. Service disruptions and incident totals stay separate.

## Collect and screen evidence

A source with the role `Supporting document` has a null publication date. The register includes the organisation’s explanation in its original context and leaves exact dates unknown. The `supporting_document` row in evidence.csv has blank date columns. These sources cannot set dates, counts or impact ratings.

The [collector guide](collectors/README.md) describes direct news and government feeds, separate outage monitoring, optional Codex screening and source checks. Cloudflare polls the fast news sources every 15 minutes, keeping candidates in a private inbox. A dedicated host runs the full source checks and Codex screening every two hours. Editorial review and historical research can continue separately from those scans. The live footer reads the last full scan independently of editorial releases. It flags a delay after eight hours. An offline copy displays only its saved time. Selected [guidance](data/advisories.json) has a source and review deadline in Singapore time. Guidance never contributes to an incident count or the public RSS feed. Installing this package does not schedule anything. Changes to the review queue have no effect on the public snapshot. A separate [release step](CONTRIBUTING.md#release-verified-corrections) allows Codex to publish confirmed new cases and corrections after checking original evidence and comparing related events. Possible exposure and ambiguous matches need human review. A contributor can edit the curated records and build the site without running the pipeline.

## Publication and reuse

The website serves the generated directory and a single dynamic path, `/status.json`. A Cloudflare Worker accepts signed scan summaries from the private collector. A Durable Object retains only the newest result. No article, incident, queue entry or free text can be submitted through that path. The browser refreshes status once a minute while visible and on reconnection. A failed status request leaves the last displayed time in place and flags status as unavailable. Static exports retain the dated edition scan. Local files make no network requests.

For deployment, build from a clean checkout, run the tests, check the route in [wrangler.jsonc](wrangler.jsonc) and use `wrangler deploy` with the hosting account. The route applies only to the SafeSG subdomain. The contributor workflow has no publishing credentials. See [automatic scan status](collectors/README.md#automatic-scan-status) for initial setup. Subsequent scans update status without a site deployment.

Original software uses the [MIT licence](LICENSE). Original data and documentation use [CC BY 4.0](LICENSE-DATA.md). Third-party marks, source publications and dependencies retain their own terms. The build writes the attribution list to `dist/THIRD-PARTY.txt`. The project uses original publisher links and does not include scraped article archives or private intake files.

### SafeSG Quarterly

The [newsletter](https://breaches.01-digital.com/quarterly) and its separate [RSS feed](https://breaches.01-digital.com/quarterly.xml) contain only public material. Add a new item with a permanent URL and unique ID for each issue. Keep the preview ID distinct. Do not place a draft, subscriber list or recipient-level delivery log in this repository.

The subscription form sends a same-origin POST to the Worker. A private D1 binding holds pending requests separately from the incident register. The table contains email, request time, consent version and an optional confirmation time. An accepted request does not authorise a newsletter send. An address needs independent verification before delivery. This Worker sends no mail. The scanner cannot read the list through its API.

Local development uses Wrangler with a local D1 database. Run `wrangler d1 migrations apply QUARTERLY_DB --local` before testing. A fork must use its own database, rate-limit namespace, routes and domains. Use a reserved example.invalid address for testing. The daily cleanup removes unconfirmed entries after 90 days. An operator can remove a withdrawn request earlier, including from the pending confirmation queue. Never print individual addresses in a public issue, operational report or CI log.

### Incident accounts

The [editorial checklist](REVIEWING.md#reconstruct-a-new-or-revised-incident) applies to every new or revised incident. The current supplement lives in `data/incident-context.json`. The build produces `incident-context.csv` (one row per sourced note) and `incident-context.json` (grouped by ID). Join using incident ID and UUID for the same edition. Multiple rows can describe one event. Missing topics indicate that the account has no additional note on that question. These reader annotations are separate from the immutable incident exports and historical snapshots. Save a copy of the supplement with any analysis that depends on its wording.

### Reader interface

The build assembles the current reader interface from `src/design/`. It fingerprints the stylesheet, script and illustration set together. Sector artwork is selected from the published incident data. The offline edition embeds its own assets. Saved editions keep their original HTML. Before releasing a visual change, run the browser, hosted, mobile and incident checks described above.

The root IndexNow verification file is public by design. The build writes it from `src/design/indexnow.txt`. Submit only canonical URLs that have changed, after verifying the release at the public origin. The build itself makes no indexing requests.
