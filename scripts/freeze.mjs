import { freeze, readExports, inspectEdition } from "./editions.mjs";
import { prepareSupplement } from "./assessment-editions.mjs";
const files = readExports("dist");
const saveSupplement = prepareSupplement(files);
const result = freeze(files);
const saved = saveSupplement();
console.log(
  inspectEdition(files).version,
  result || saved
    ? "edition and harm assessment saved. Rebuild to include both."
    : "already saved and verified.",
);
