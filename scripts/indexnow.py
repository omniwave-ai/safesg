"""SafeSG release notifications. Read-only unless --submit is explicit.

Run from the publishing checkout with its existing scanner Python environment.
The first baseline is the edition whose entire sitemap was accepted on
26 Dec 2026. Retain .local/indexnow/ with the publisher when moving machines.
"""
import argparse
import fcntl
import html
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HOST = "breaches.01-digital.com"
SITE = "https://" + HOST
ENDPOINT = "https://api.indexnow.org/indexnow"
BASELINE = "2026-12-25.3"


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def records(folder, version):
    directory = folder / version
    manifest = json.loads((directory / "manifest.json").read_bytes())
    harm = json.loads((directory / "harm-manifest.json").read_bytes())

    def load(name, metadata):
        raw = (directory / name).read_bytes()
        require(digest(raw) == metadata["sha256"][name], "Invalid archive " + name)
        return json.loads(raw)

    data = load("incidents.json", manifest)
    scores = load("harm.json", harm)
    require(version == data["release"]["version"] == scores["edition"], "Wrong edition")
    result = {row["id"]: (row, []) for row in data["records"]}
    require(len(result) == manifest["records"] == len(data["records"]), "Invalid record count")
    for group in scores["groups"]:
        result[group["incident_id"]][1].append(group)
    return result


def changes(folder, previous, current):
    for version in (previous, current):
        require(re.fullmatch(r"\d{4}-\d{2}-\d{2}\.\d+", version), "Invalid version")
    order = [entry["version"] for entry in json.loads((folder / "index.json").read_bytes())]
    require(order[0] == current and previous in order, "Missing baseline or stale release")
    before = records(folder, previous)
    after = records(folder, current)
    ids = sorted(key for key, row in after.items() if before.get(key) != row)
    require(all(re.fullmatch(r"SG-\d+", key) for key in ids), "Unexpected incident ID")
    urls = [SITE + "/incidents/" + key for key in ids]
    if urls:
        urls.insert(0, SITE + "/")
    require(len(urls) <= 10000, "Split large update before submitting")
    return urls


def editorial_state(root):
    # Track reader copy separately from immutable research editions.
    source = root / "src/newsroom.json"
    if not source.exists():
        return {}
    dist = root / "dist"
    entries = json.loads(source.read_bytes())
    cards = root / "src/disruption.json"
    disruptions = json.loads(cards.read_bytes()) if cards.exists() else {}
    state = {}
    for record in json.loads((dist / "incidents.json").read_bytes())["records"]:
        key = record["id"]
        require(re.fullmatch(r"SG-\d+", key), "Invalid incident ID")
        entry = entries[key]
        page = (dist / "incidents" / (key + ".html")).read_text()
        title = re.search(r"<h1>(.*?)</h1>", page)
        require(title and html.unescape(title[1]) == entry["headline"], "Rebuild " + key)
        fields = {k: v for k, v in entry.items() if k not in ("original", "revision")}
        if key in disruptions:
            fields["disruption"] = disruptions[key]
            require('class="disruption-card"' in page, "Rebuild disruption assessment " + key)
        state[key] = digest(json.dumps(fields, sort_keys=True).encode())
    return state


def profile_state(dist):
    # Only multi-incident profiles are indexable. Ignore global navigation and scanner times.
    state = {}
    for path in sorted((dist / "organisations").glob("*.html")):
        page = path.read_text()
        if 'content="noindex"' in page:
            continue
        require(re.fullmatch(r"[a-z0-9-]+", path.stem), "Invalid profile path")
        article = re.search(r"<article class=library>(.*?)</article>", page, re.S)
        require(article, "Missing organisation history " + path.stem)
        state[path.stem] = digest(article[1].encode())
    return state


def save(path, value):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, indent=2) + "\n")
    temp.replace(path)


def publish(root, session, submit=False):
    dist = root / "dist"
    state = root / ".local" / "indexnow"
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (state / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        pending = state / "pending.json"
        require(not pending.exists(), "Inspect unresolved IndexNow request before retrying")
        checkpoint = state / "latest.json"
        prior = json.loads(checkpoint.read_bytes()) if checkpoint.exists() else {}
        previous = prior.get("version", BASELINE)
        manifest = (dist / "manifest.json").read_bytes()
        version = json.loads(manifest)["version"]
        require(version == json.loads((root / "data/release.json").read_bytes())["version"],
                "Build does not match checkout")
        editorial = editorial_state(root)
        require(editorial or not prior.get("editorial"), "Missing newsroom copy")
        edited = [SITE + "/incidents/" + key for key, value in editorial.items()
                  if prior.get("editorial", {}).get(key) != value]
        profiles = profile_state(dist)
        edited.extend(SITE + "/organisations/" + key for key, value in profiles.items()
                      if prior.get("profiles", {}).get(key) != value)
        # Notices can change without an incident or profile edit. Compare the
        # editorial inputs, not global navigation or a changing build timestamp.
        guidance = root / "data/advisories.json"
        notice_hash = digest(guidance.read_bytes()) if guidance.exists() else None
        if notice_hash and notice_hash != prior.get("advisories") and (
                previous != version or "advisories" in prior):
            edited.append(SITE + "/notices")
        if version == previous and not edited:
            return {"version": version, "status": "unchanged"}
        releases = dist / "releases"
        urls = changes(releases, previous, version) if previous != version else []
        if edited:
            urls = sorted(set(urls + edited + [SITE + "/"]))
        require(len(urls) <= 10000, "Split large update before submitting")
        require(manifest == (releases / version / "manifest.json").read_bytes(), "Unfrozen release")
        target = state / (version + ".json")
        if version == previous:
            # Keep the edition receipt and each later editorial submission.
            sequence = prior.get("sequence", 0) + 1
            target = state / (version + "-copy-" + str(sequence) + ".json")
        else:
            sequence = 0
        require(not target.exists(), "Check saved receipt before retrying")

        def get(url):
            response = session.get(url, timeout=20, allow_redirects=False)
            require(response.status_code == 200, "Public URL unavailable " + url)
            require("noindex" not in response.headers.get("X-Robots-Tag", "").lower(),
                    "Indexing forbidden " + url)
            return response.content

        key = (root / "src/design/indexnow.txt").read_text().strip()
        require(re.fullmatch(r"[a-zA-Z0-9-]{8,128}", key), "Invalid site key")
        location = SITE + "/" + key + ".txt"
        require(get(location).strip() == key.encode(), "Public key mismatch")
        sitemap = ET.fromstring(get(SITE + "/sitemap.xml"))
        allowed = {element.text for element in sitemap.findall(".//{*}loc")}
        require(set(urls) <= allowed, "Some URLs are absent from the live sitemap")
        def verify(url):
            local = (dist / ((url[len(SITE) + 1:] or "index") + ".html")).read_bytes()
            # Cloudflare can append a performance beacon before the closing html tag.
            page = get(url)
            require(b'<link rel="canonical" href="' + url.encode() + b'">' in page and
                    local.split(b"</html>")[0] in page, "Live page mismatch " + url)
        with ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(verify, urls))
        require(get(SITE + "/manifest.json") == manifest, "Live manifest mismatch")
        receipt = {"previous": previous, "version": version, "urls": urls,
                   "at": datetime.now(timezone.utc).isoformat(), "status": "verified"}
        if not submit:
            return receipt
        if urls:
            payload = dict(host=HOST, key=key, keyLocation=location, urlList=urls)
            # A timeout after sending is ambiguous. Never replay it automatically.
            save(pending, {**receipt, "status": "sending"})
            response = session.post(ENDPOINT, json=payload, timeout=25, allow_redirects=False)
            code = response.status_code
            receipt["http"] = code
            if code not in (200, 202):
                save(state / "error.json", {**receipt, "status": "failed"})
                if 400 <= code < 500 and code != 408:
                    pending.unlink()
                raise RuntimeError(f"IndexNow HTTP {code}. Check .local/indexnow/ before retrying")
            receipt["status"] = "accepted" if code == 200 else "accepted-pending-key-check"
        else:
            receipt["status"] = "no-incident-changes"
        snapshot = {**receipt, "editorial": editorial, "profiles": profiles, "advisories": notice_hash, "sequence": sequence}
        save(target, snapshot)
        save(checkpoint, snapshot)
        pending.unlink(missing_ok=True)
        return receipt


if __name__ == "__main__":
    import requests

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--submit", action="store_true", help="Notify IndexNow after live validation")
    options = parser.parse_args()
    with requests.Session() as client:
        client.headers["User-Agent"] = "SafeSG verification/1.0 (+https://breaches.01-digital.com/research)"
        print(json.dumps(publish(ROOT, client, options.submit)))
