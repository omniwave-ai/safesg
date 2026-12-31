import assert from "node:assert/strict";
import test from "node:test";
import { homeReading, readerIntro } from "../src/register-links.js";

const links = (markup) =>
  [...markup.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

test("Home offers the full directory and one Quarterly invitation after results", () => {
  assert.deepEqual(links(homeReading()), ["/read","/quarterly"]);
});

test("reader navigation provides clean routes and the release cutoff", () => {
  const html = readerIntro(99, "1 Jan 2027");
  assert.match(html, /99 incidents through 1 Jan 2027/);
  assert.deepEqual(links(html), ["/","/collections"]);
});
