import { contactDraft } from "./contact.js";
const agenda = [
  [
    "How long before a breach becomes public?",
    "Use <code>timing</code> to compare discovery and first public disclosure in Singapore calendar days. Count same-day cases as zero. Report the median alongside the number of usable, missing and reversed date pairs.",
    "Check which sectors lack dates. Can we generalise from the remaining cases? A public notice alone cannot tell us when an affected person heard the news.",
  ],
  [
    "Would two reviewers classify the same data alike?",
    'Start with <a href="#SG-0057">NHG Health</a>. The notice distinguishes chronic disease codes from patient medical records. How should the register reflect that distinction?',
    "Ask two readers to independently label ten public healthcare notices. Share the definitions, the number of agreements and one disagreement with a proposed rule. Include the incident IDs so others can repeat the review.",
  ],
  [
    "Which sectors depend on regulatory reporting?",
    "Run <code>coverage</code> to count how each sector enters the register. Calculate the share listed through PDPC publications in each sector, then compare the sector rankings after removing those entries.",
    "Show the counts behind each percentage. This measures which incidents reach our register. Estimating the likelihood of a breach would also require data on organisations outside it.",
  ],
];

const projects = [
  [
    "Trace a supplier across incidents",
    "suppliers",
    "Build a searchable list of providers and the services they support. Keep the incident ID and source beside each relationship. A shared provider alone cannot establish a common cause.",
  ],
  [
    "Plot the time to disclosure",
    "timing",
    "Draw a histogram from pairs. Give same-day disclosures their own bar and show how many records lack a date. Link each bar to the incident IDs behind it.",
  ],
  [
    "Compare reporting routes by sector",
    "coverage",
    "Turn the counts into a table with one row per sector and a column per listing route. Add totals and check that the grand total matches the edition’s incident count.",
  ],
];

export function projectSection(base, developer = false) {
  const draft = developer
    ? contactDraft(
        "project",
        "I built [project] with SafeSG’s [dataset or endpoint] to help [who it’s for] answer [question].",
        "You can try it here [public link]. I’d like feedback on [specific detail].",
      )
    : contactDraft(
        "study",
        "I tested [question] using SafeSG edition [version]. I found [result or uncertainty].",
        "I used [method]. The main limitation was [limitation].",
        "Here’s how to reproduce it [public link or steps]. Could you check [specific point]?",
      );
  const items = developer ? projects : agenda;
  return `<section class="sg-projects" aria-labelledby="project-title">
    <h2 id="project-title">${developer ? "Build with the register" : "Open research questions"}</h2>
    <p>${developer ? "The starter kit includes three Python examples and a copy of this edition’s data. Extract the ZIP and run a command below in that folder. Each example prints JSON offline with Python 3.8 or later." : "Help us test how SafeSG counts and classifies breaches. Choose a question below and share your method, edition and findings, even if the results are inconclusive."}</p>
    ${items
      .map(
        ([title, first, second], i) => `<details>
      <summary><span aria-hidden="true">0${i + 1}</span>${title}</summary>
      ${developer ? `<p><code>python3 study.py ${first}</code></p>` : `<p>${first}</p>`}
      <p>${second}</p>
    </details>`,
      )
      .join("")}
    <div class="sg-project-links">
      <a href="${base}safesg-starters.zip" download>Python starter kit (ZIP) ↓</a>
      <a href="${draft.replace("&body=", "&amp;body=")}">${developer ? "Email your project" : "Email your findings"} →</a>
      <a href="#contribute">Other ways to contribute</a>
    </div>
    ${developer ? "" : '<p class="note">The kit includes data and code for timing and coverage. See <a href="#api">how to run the examples</a>.</p>'}
  </section>`;
}
