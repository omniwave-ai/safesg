"""SafeSG release notifications. Read-only unless --submit is explicit.

Run from the publishing checkout with its existing scanner Python environment.
The first baseline is the edition whose entire sitemap was accepted on
26 Dec 2026. Retain .local/indexnow/ with the publisher when moving machines.
"""
import argparse
import fcntl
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
        previous = json.loads(checkpoint.read_bytes())["version"] if checkpoint.exists() else BASELINE
        manifest = (dist / "manifest.json").read_bytes()
        version = json.loads(manifest)["version"]
        require(version == json.loads((root / "data/release.json").read_bytes())["version"],
                "Build does not match checkout")
        if version == previous:
            return {"version": version, "status": "unchanged"}
        releases = dist / "releases"
        urls = changes(releases, previous, version)
        require(manifest == (releases / version / "manifest.json").read_bytes(), "Unfrozen release")
        require(not (state / (version + ".json")).exists(), "Check saved receipt before retrying")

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
        for url in urls:
            local = (dist / ((url[len(SITE) + 1:] or "index") + ".html")).read_bytes()
            # Cloudflare can append a performance beacon before the closing html tag.
            page = get(url)
            require(b'<link rel="canonical" href="' + url.encode() + b'">' in page and
                    local.split(b"</html>")[0] in page, "Live page mismatch " + url)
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
        save(state / (version + ".json"), receipt)
        save(checkpoint, receipt)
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
