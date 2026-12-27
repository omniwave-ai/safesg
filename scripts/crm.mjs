// Read-only operational queries. Never print confirmation or removal tokens.
import { execFileSync } from "node:child_process";
const [report = "summary", term = ""] = process.argv.slice(2);
const search = Buffer.from(term.trim().toLowerCase()).toString("hex");
const queries = {
  summary:
    "SELECT list,replace(subscription,'Confirmed','Active') subscription,COUNT(*) AS total FROM crm_people GROUP BY list,subscription",
  people: `SELECT list,email,replace(subscription,'Confirmed','Active') subscription,source,latest,datetime(requested_at,'unixepoch','+8 hours') signup_sgt,datetime(confirmed_at,'unixepoch','+8 hours') activated_sgt,datetime(last_sent,'unixepoch','+8 hours') sent_sgt,datetime(removed_at,'unixepoch','+8 hours') removed_sgt FROM crm_people WHERE instr(lower(coalesce(email,'')||' '||replace(subscription,'Confirmed','Active')||' '||source||' '||coalesce(latest,'')),cast(x'${search}' AS TEXT))>0 ORDER BY requested_at DESC LIMIT 100`,
  campaigns: "SELECT * FROM crm_campaigns ORDER BY latest_queue DESC LIMIT 100",
  activity:
    "SELECT date(requested_at,'unixepoch','+8 hours') day_sgt,list,source,count(*) signups,count(confirmed_at) activated FROM crm_people GROUP BY 1,2,3 ORDER BY 1 DESC LIMIT 100",
  security:
    "SELECT datetime(n.seen,'unixepoch','+8 hours') AS first_seen_sgt,n.attempts,CASE WHEN n.provider IS NULL THEN CASE WHEN n.seen<=unixepoch()-82800 THEN 'expired' ELSE 'queued' END ELSE coalesce((SELECT kind FROM crm_events WHERE provider=n.provider ORDER BY occurred DESC LIMIT 1),'accepted') END AS status FROM crm_access_notice n ORDER BY n.seen DESC LIMIT 20",
  health:
    "SELECT (SELECT count(*) FROM alert_subscribers) alerts,(SELECT count(*) FROM quarterly_requests) quarterly,(SELECT count(*) FROM alert_outbox WHERE accepted_id IS NULL) unaccepted,(SELECT count(*) FROM crm_events) events,(SELECT datetime(max(occurred),'unixepoch','+8 hours') FROM crm_events) last_event_sgt",
};
if (!Object.hasOwn(queries, report))
  throw Error("Choose summary, people, campaigns, activity, security or health");
const raw = execFileSync(
  process.env.WRANGLER || "wrangler",
  [
    "d1",
    "execute",
    "safesg-quarterly",
    "--remote",
    "--json",
    "--command",
    queries[report],
  ],
  { encoding: "utf8" },
);
const [result] = JSON.parse(raw);
if (!result.success) throw Error("CRM unavailable");
console.log(JSON.stringify(result.results, null, 2));
