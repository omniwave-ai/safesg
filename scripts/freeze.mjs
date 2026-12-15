import { freeze, readExports, inspectEdition } from "./editions.mjs";
const files = readExports("dist");
const result = freeze(files);
console.log(
  inspectEdition(files).version,
  result
    ? "saved in data/editions. Rebuild to include this release."
    : "already saved and verified.",
);
