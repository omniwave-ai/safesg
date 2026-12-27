import { contactDraft } from "./contact.js";
import { esc, format, listingDate, searchRecords } from "./model.js";
import { brand, searchBox, caption } from "./reading.js";
import { populationText } from "./geography.js";
import { byLatest, workTypes } from "./public-data.js";

// Select the intended episode and source, even if newer evidence changes the order.
export const starterTasks = [
  {
    id: "SG-0047",
    title: "Check a source pair",
    field: "sources",
    publisher: "Secura Group",
    day: "2026-12-04",
    guide:
      "Compare the SGX filing with its attachment. Are they independent accounts? What does the unit “shareholders” tell us?",
  },
  {
    id: "SG-2027",
    title: "Locate the passage",
    field: "notified",
    publisher: "Ministry of Education",
    day: "2024-05-07",
    guide:
      "Read paragraphs 12 and 13. Who did the ministry email, and when? Can we tell how many records were viewed?",
  },
  {
    id: "SG-3225",
    title: "Check the geography",
    field: "geography",
    publisher: "CNA",
    day: "2019-12-14",
    guide:
      "Compare the first report with the PDPC decision. Cite the Singapore figure and the wider total. Does one include the other?",
  },
  {
    id: "SG-2029",
    title: "Check a timeline",
    field: "disclosed",
    publisher: "YKGI",
    day: "2024-06-19",
    guide:
      "Which came first, the issuer filing or the news story? Check whether the later figure counts people or data items.",
  },
  {
    id: "SG-3550",
    title: "Find an earlier public notice",
    field: "disclosed",
    publisher: "PDPC",
    day: "2020-09-10",
    guide:
      "Look for public reporting before the PDPC decision about a report sent to nine fleet partners. Other Grab cases are separate. If you find an earlier public report, share its date and link.",
  },
];
const workKey = (key) => Object.hasOwn(workTypes, key);
const starterFor = (r) => starterTasks.find((t) => t.id === r.id);
const sourceFor = (r, t) =>
  r.sources.find(
    (s) =>
      s.publisher === t.publisher &&
      s.published === t.day &&
      (r.id !== "SG-0047" || !s.url.endsWith(".pdf")),
  );

// Preserve local filters through the record page. Never put them in an outbound URL.
export function contributionLink(r, p, pack) {
  const state =
    p.from === "worklists"
      ? { q: p.q, task: workKey(p.task) ? p.task : "notice", page: p.page }
      : p.from === "contribute" && p.task === "starter" && starterFor(r)
        ? { task: "starter" }
        : {};
  return pack("contribute", { ...state, id: r.id });
}
export function contributionData(records, p) {
  const record = records.find((r) => r.id === p.id);
  const task =
    record &&
    (p.task === "starter"
      ? starterFor(record)
      : workKey(p.task)
        ? workTypes[p.task]
        : undefined);
  const issue = new URL(
    "https://github.com/omniwave-ai/safesg/issues/new?template=evidence.yml",
  );
  if (record) {
    issue.searchParams.set(
      "title",
      `[Evidence] ${record.id} · ${task?.title || "Correction"}`,
    );
    issue.searchParams.set("record", `${record.organisation} · ${record.id}`);
  }
  const email = contactDraft(
    "evidence" + (record ? " " + record.id : ""),
    record
      ? `I checked ${record.organisation} (${record.id}). I think [specific detail] needs a second look.`
      : "I found a public report about [organisation or service]. It concerns people in Singapore because [connection].",
    task?.guide,
    "The source is [public link], published on [date]. See [page or paragraph].",
    "It shows [what the source confirms]. I suggest [change or addition].",
    "Please leave my name off the site unless I ask otherwise.",
  );
  return { record, task, issue: issue.href, email };
}

export function evidenceTemplate({ record, task }, version) {
  return {
    id: record?.id || "",
    organisation: record?.organisation || "",
    field: task?.field || "",
    edition: version,
    question: task?.guide || "",
    public_source_url: "",
    date: "",
    passage: "",
    singapore_connection: "",
    evidence_supports: "",
    suggested_change: "",
    credit_requested: false,
  };
}

export function evidenceText(template) {
  return [
    `SafeSG · edition ${template.edition}`,
    template.id
      ? `${template.organisation} · ${template.id}`
      : "Organisation and incident ID, if known",
    template.question,
    "Public source URL and publication date",
    "Relevant page or paragraph",
    "Singapore connection",
    "One fact to confirm or correct, and any limits",
    "I prefer no credit on SafeSG. Replace this line to opt in with a public handle.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const reference = (s, label) =>
  s
    ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`
    : "";
const openStarter = (task, row) =>
  task?.id === "SG-3550" && row && !row.disclosed;
export function starters(records, pack, group = "all") {
  return starterTasks
    .filter(
      (t) =>
        group === "all" ||
        openStarter(
          t,
          records.find((r) => r.id === t.id),
        ) ===
          (group === "open"),
    )
    .sort((a, b) => Number(b.id === "SG-3550") - Number(a.id === "SG-3550"))
    .map((t) => {
      const r = records.find((x) => x.id === t.id);
      if (!r) return "";
      const source = sourceFor(r, t);
      const href = pack
        ? pack("contribute", { task: "starter", id: r.id })
        : "incidents/" + r.id + ".html";
      return `<li><a class=starter-link href="${esc(href)}">${pack ? brand(r) : ""}<b>${esc(r.organisation)}</b> · ${esc(t.title)} →</a>
      <p>${esc(t.guide)}</p>${reference(source, t.publisher + " · " + format(t.day))}</li>`;
    })
    .join("");
}

function focus({ record: r, task }, p, pack) {
  if (!r) return "";
  const practice = p.task === "starter" && task && !openStarter(task, r);
  const fromList = task && workKey(p.task);
  const state = fromList
    ? { q: p.q, task: p.task === "notice" ? null : p.task, page: p.page }
    : {};
  const back = fromList ? pack("worklists", state) : "#contribute";
  const recordLink = pack(
    r.id,
    fromList
      ? { ...state, from: "worklists" }
      : { from: "contribute", task: task ? "starter" : null },
  );
  const sources = r.sources.map((s, i) =>
    reference(
      s,
      `${i + 1}. ${s.publisher}${s.published ? " · " + format(s.published) : ""}`,
    ),
  );
  return `<section class=task-help>
    <a href="${esc(back)}">← ${fromList ? "Back to tasks" : "All contributions"}</a>
    <h2>${practice ? "Practice · " : ""}${esc(task?.title || "Check this record")}</h2>
    ${practice ? "<p>This example has an answer in the register. Send a note only if you find a correction or new evidence.</p>" : ""}
    <a class=starter-link href="${esc(recordLink)}">${brand(r)}<b>${esc(r.organisation)}</b> · ${r.id} →</a>
    <p>${esc(task?.guide || r.title)}</p>
    <div class=task-sources>${sources.join("")}</div>
    </section>`;
}
function example(records) {
  const r = records.find((row) => row.id === "SG-2029");
  if (!r) return "";
  const at = (date) => r.sources.find((s) => s.published === date);
  const first = at("2024-06-19"),
    later = at("2024-06-21"),
    report = at("2024-06-25");
  if (!first || !later || !report) return "";
  return `<details class=example><summary>Example · How to check a date</summary>
    <p><a href="#SG-2029">SG-2029 · Chicha San Chen</a> — ${reference(first, "YKGI’s SGX filing")} disclosed the membership incident on 19 June 2024, before ${reference(report, "CNA’s 25 June report")}. The ${reference(later, "21 June update")} counted 247,185 pieces of personal data. The number of members affected remains unknown.</p>
    <p>One useful finding would be “Use 19 June 2024 for the public disclosure. The first SGX filing names the same Singapore membership service.” Include the filing link.</p></details>`;
}

// Search the full edition locally. Only the chosen public ID travels to the form.
function findIncident() {
  return `<h2>Suggest a correction</h2>
    <p>Search all years by organisation, service or incident ID. Choose the record you want to correct.</p>
    <div class="filter-row notice-search">${searchBox("evidence-finder", "all incidents for a correction")}</div>
    <div id="evidence-matches" aria-live="polite"></div>`;
}

export function correctionMatches(records, query) {
  if (!query.trim()) return "";
  const rows = records.filter(searchRecords(query)).sort(byLatest);
  if (!rows.length)
    return "<p>No matches. Try a different name or share the public source below.</p>";
  const links = rows
    .slice(0, 5)
    .map(
      (r) =>
        `<a href="#contribute?id=${esc(r.id)}">${brand(r)}<span>${esc(r.organisation)} · ${r.id}<small>${r.disclosed ? "Disclosed" : "PDPC publication"} ${format(listingDate(r))} · ${esc(caption(r))}</small></span></a>`,
    )
    .join("");
  return rows.length > 5
    ? `<p>Showing the latest 5 of ${rows.length} matches. Add a name or ID to narrow the results.</p>${links}`
    : links;
}

export function contributionHub(records, staticPage = false) {
  const hasNHG = records.some((r) => r.id === "SG-0057");
  const securityLink = hasNHG
    ? staticPage
      ? "#SG-0057"
      : "#contribute?id=SG-0057"
    : "#worklists";
  return `<div class="hub-paths">
    <a href="#research">
      <span>Researchers</span>
      <strong>Test our methods</strong>
      <span>Check how long breaches take to become public.</span>
    </a>
    <a href="#api">
      <span>Developers</span>
      <strong>Build with the API</strong>
      <span>Compare reporting routes across sectors.</span>
    </a>
    <a href="${securityLink}">
      <span>Security practitioners</span>
      <strong>Review ${hasNHG ? "NHG Health" : "a case"}</strong>
      <span>Check which exposed data fields the sources confirm.</span>
    </a>
  </div>
  <p class="hub-contact">Have a project in mind? <a href="${esc(contactDraft("collaboration", "I’m working on [project or question]. I think it could help [who would benefit] by [how].", "Could we explore [one concrete way to work together]? I can contribute [time, expertise or a public resource]."))}">Email 01 Digital about SafeSG →</a></p>`;
}

export function contributionSpotlight(records) {
  return `<div class="hub-notes">
    <section>
      <h2>Why SafeSG is open source</h2>
      <p>Anyone can trace a figure back to its source, reproduce a chart or propose a correction. We share the code so other teams can build their own registers.</p>
      <p>Our code uses the MIT licence. Our original data and writing use CC BY 4.0. Publisher content and logos retain their own terms.</p>
      <a href="https://github.com/omniwave-ai/safesg">Explore SafeSG on GitHub ↗</a>
    </section>
    <section>
      <h2>Contributor spotlight</h2>
      ${
        records.some((r) => r.id === "SG-3225")
          ? `<p>How many people in Singapore did the 2019 Love, Bonito breach affect? The retailer reported <strong>4,474</strong> here. The wider count of <strong>5,561</strong> customers already includes them.</p>
      <a href="#SG-3225">See the figures and sources →</a>`
          : ""
      }
      <p>Want to share how you checked a record? Tell us when you submit it. We’ll ask for separate permission before featuring your name or profile here.</p>
    </section>
  </div>`;
}

export function contributionPage(records, requests, p, pack) {
  const selection = contributionData(records, p);
  const { record, issue, email } = selection;
  const notices = records.filter((r) => requests.includes(r.id)).sort(byLatest);
  const largest = records
    .filter((r) => r.sources.length === 1 && r.profile.scale.people)
    .sort(
      (a, b) =>
        b.profile.scale.people - a.profile.scale.people ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 10);
  const open = starters(records, pack, "open");
  const start = `<h2>Contributor tasks</h2>
    ${open ? '<ul class="starter-list">' + open + "</ul>" : ""}
    <p><a href="#worklists">Browse all contributor tasks →</a></p>`;
  const practice = `<details class="practice"><summary>Practise checking a source</summary>
    <p>These questions already have answers. Use the linked sources to check them yourself.</p>
    <ul class="starter-list">${starters(records, pack, "practice")}</ul>
    ${example(records)}</details>`;
  const hub = !record && !p.new;
  return `<div class=contribution>
    ${
      hub
        ? `<h1>Contribute to SafeSG</h1>
    <p>Help us check Singapore’s breach records, test our methods or build with the data.</p>
    ${contributionHub(records)}`
        : `<h1>Help improve SafeSG</h1>
    <p>Send us a public source. You can contribute without writing code or joining GitHub.</p>`
    }
    ${record ? focus(selection, p, pack) : findIncident()}
    <h2>${record ? "Share your finding" : "Share a source"}</h2>
    <p>Include the link, publication date and Singapore connection. Point to the passage that supports your finding. For a figure, say what it counts and where it applies.</p>
    <p class=contribution-privacy><strong>Public evidence only.</strong> Leave out personal details, private messages, screenshots, credentials and leaked files. Report security vulnerabilities directly to the service through its security channel.</p>
    <div class="contribution-actions share-source">
      <a class="btn dark" href="${esc(email)}">Email a source</a>
      <a class="btn" target="_blank" rel="noopener noreferrer" href="${esc(issue)}">Use GitHub (public) ↗</a>
    </div>
    <p class=contribution-meta>Email opens a draft to hello@01-digital.com, our sponsor 01 Digital’s general inbox. Your address is visible to the team. GitHub displays submissions publicly and requires an account.</p>
    <p>An editor checks your source. We explain accepted changes under Corrections on each record. We credit you only if you ask. <a href="https://github.com/omniwave-ai/safesg/blob/main/CONTRIBUTING.md" rel=noreferrer>Review process and licences ↗</a></p>
    ${hub ? contributionSpotlight(records) : ""}
    ${record || p.new ? "" : start}
    ${record ? "" : '<details class="contributor-template"><summary>Use a contribution template</summary>'}
    <div class=contribution-actions>
      <button id=copy-note type=button>Copy template</button>
      <button id=suggest type=button>ICON_Download01 Download ${record ? "correction for " + record.id : "template"} (JSON)</button>
    </div>
    <div id=copy-result role=status></div>
    ${record ? "" : "</details>"}
    ${!record && !p.new ? practice : ""}
    ${p.new ? '<p><a href="#contribute">Browse starter tasks →</a></p>' : ""}
    <details class="notice-tasks"><summary>Find an original notice</summary>
    <p>Look for a dated company statement or official filing about the same service. Keep private customer emails private.</p>
    <ul id=notice-requests>${notices.map((r) => `<li><a href="#contribute?task=notice&amp;id=${r.id}">${esc(r.organisation)}</a> · ${format(r.disclosed)}</li>`).join("")}</ul></details>
    <details id=second-source><summary>Find a second source for the largest groups</summary>
    <ol>${largest.map((r) => `<li><a href="#${r.id}">${esc(r.organisation)}</a> · ${esc(populationText(r, true))} · ${esc(r.profile.exposure)}</li>`).join("")}</ol></details>
    <p><a href="#worklists?task=disclosure">Trace an earlier disclosure</a> · <a href="#worklists?task=geography">Check a Singapore figure</a> · <a href="#archive?state=unlinked">Unlinked PDPC decisions</a></p>
  </div>`;
}

export function bindContribution(root, records, version, p, download) {
  const template = evidenceTemplate(contributionData(records, p), version);
  const finder = root.querySelector("#evidence-finder");
  if (finder) {
    const matches = root.querySelector("#evidence-matches");
    finder.oninput = () => {
      matches.innerHTML = correctionMatches(records, finder.value);
    };
  }
  const copy = root.querySelector("#copy-note");
  const result = root.querySelector("#copy-result");
  root.querySelector("#suggest").onclick = () =>
    download(
      template.id ? template.id + "-correction.json" : "suggestion.json",
      JSON.stringify(template, null, 2) + "\n",
    );
  copy.onclick = async () => {
    const text = evidenceText(template);
    try {
      await navigator.clipboard.writeText(text);
      result.textContent = "Template copied. Add your evidence before sharing.";
    } catch {
      result.textContent = "Select and copy the template below.";
      const fallback = document.createElement("textarea");
      fallback.readOnly = true;
      fallback.value = text;
      fallback.setAttribute("aria-label", "Evidence template");
      fallback.rows = 9;
      result.append(fallback);
      fallback.select();
    }
  };
}
