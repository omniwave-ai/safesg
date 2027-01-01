import { esc } from "./model.js";

// Retire a comparison if either account loses the evidence it depends on.
const notes = {
  "SG-1288": [
    "found no evidence that the attacker took the files",
    "SG-1292",
    "What evidence shows that files left the server?",
    "At Bud Studio, investigators found changes to the storage server but no evidence of data theft. At ",
    "D’League",
    ", an intruder copied data before encrypting the system. The key question for customers is whether anyone else now holds their information.",
  ],
  "SG-1292": [
    "stole data before encrypting",
    "SG-1288",
    "What would restoring a backup resolve?",
    "A backup can restore access to files. It cannot retrieve the copy taken from D’League. In the ",
    "Bud Studio",
    " investigation, investigators found changes to the server but no evidence that a copy left it.",
  ],
  "SG-3097": [
    "reused a returned invoice as printer paper",
    "SG-3102",
    "How did a returned invoice reach another customer?",
    "The printer turned a returned invoice into a document for another customer. At ",
    "Hazel Florist",
    ", old order forms went out as hamper lining. Both cases point to the same practical check. Can staff put used forms straight into a secure disposal bin?",
  ],
  "SG-3102": [
    "used old order forms to line a hamper",
    "SG-3097",
    "What else can travel with a delivery?",
    "The packing material exposed details from several orders. At ",
    "Furnituremart",
    ", one reused sheet exposed a previous customer’s invoice on the reverse. A dispatch check needs to cover the packaging and both sides of any enclosed paperwork.",
  ],
};

export function pairedReading(record, records) {
  const note = notes[record.id];
  if (!note || !record.summary.includes(note[0])) return "";
  const [, id, heading, before, label, after] = note;
  const peer = records.find((row) => row.id === id);
  if (!peer?.summary?.includes(notes[id][0])) return "";
  return `<section class="case-notes paired-reading"><h2>${esc(heading)}</h2><p>${esc(before)}<a href="#${id}">${esc(label)}</a>${esc(after)}</p></section>`;
}
