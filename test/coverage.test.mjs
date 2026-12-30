import { test } from "node:test";
import assert from "node:assert/strict";
import { focus } from "../scripts/review-focus.mjs";
import { coverage } from "../src/coverage.js";
import { installHarm } from "../src/harm-label.js";

test("Coverage uses confirmed incidents only and counts each incident once", () => {
  const yes=["A", 60, [0]], no=["B",null,[0],"details"];
  installHarm({a:[yes],b:[yes,no],c:[no],d:[no],e:[yes,["C",33,[0]]]});
  const records = ["a","b","c","d","e"].map(id=>({id,status:id==="d"?"Reported":"Confirmed"}));
  assert.deepEqual(coverage(records),{full:2,partial:1,none:1,service:0});
});
test("Evidence review preserves questions and limits and rejects stale explanations", () => {
  const groups = [{group:"A",gap:"details",references:[1]},{group:"B",references:[2]}];
  const packet={groups,evidence:"x"},reader={evidence:"x",groups:{A:{missing:"Which documents?"},B:{limit:"Other fields unclear."}}};
  const check = (...checks) => focus(packet,reader,{checks});
  assert.equal(check("scope").priority,2);
  assert.equal(check("source changed").priority,0);
  assert.equal(check("details").priority,1);
  assert.equal(check("exposure").questions[0].group,"B");
  assert.equal(check("details").questions.length,2);
  reader.evidence="old";
  assert.deepEqual(check("details").questions,[]);
  assert.equal(check("details").refresh,true);
});
