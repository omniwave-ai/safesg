"""Send only typed check results to the SafeSG status endpoint."""
from datetime import datetime
import hashlib
import hmac
import json
import os
import ssl
import sys
import time
from urllib.error import HTTPError
from transport import HTTPSHandler
from urllib.request import Request, build_opener

import certifi
import direct
import health

ENDPOINT = "https://breaches.01-digital.com/status.json"


def millis(value):
    if value is None:
        return None
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.utcoffset() is None:
        raise ValueError("Scan timestamps need a time zone")
    return int(stamp.timestamp() * 1000)


def encode(snapshot):
    """No caller-supplied free text is allowed, even in a failed cycle."""
    rows = snapshot["checks"]
    expected = list(health.LABELS.values())
    if [c["source"] for c in rows] != expected or type(snapshot["cycle_ok"]) is not bool:
        raise ValueError("Unexpected source roster or cycle status")
    checks = {}
    for source, row in zip(expected, rows):
        if type(row["ok"]) is not bool:
            raise ValueError("Expected a boolean source result")
        checks[source] = [millis(row["checked"]), millis(row["last_success"]), row["ok"]]
    return json.dumps(
        [millis(snapshot["completed"]), snapshot["cycle_ok"], checks],
        separators=(",", ":"),
    ).encode("ascii")


def send(body, key):
    signature = hmac.new(key.encode("ascii"), body, hashlib.sha256).hexdigest()
    client = build_opener(
        HTTPSHandler(context=ssl.create_default_context(cafile=certifi.where())),
        direct.NoRedirect,
    )
    request = Request(ENDPOINT, data=body, headers={
        "Content-Type": "application/json",
        "X-SafeSG-Signature": signature,
        "User-Agent": "SafeSG/1.0 (scan completion)",
    })
    with client.open(request, timeout=10) as response:
        return json.loads(response.read(1024))


def sync(local, snapshot):
    """Runs under the cycle lock after durable local completion. Off in fresh clones."""
    settings = local / "status-secrets.json"
    if not settings.exists():
        return "disabled"
    receipt = {"completed": snapshot["completed"], "result": "failed"}
    try:
        if settings.is_symlink() or settings.stat().st_mode & 0o077:
            raise ValueError("Signing file requires owner-only permissions")
        key = json.loads(settings.read_text())["SCAN_SIGNING_KEY"]
        if len(key) < 32:
            raise ValueError("Invalid signing key")
        body = encode(snapshot)
        for attempt in range(2):
            try:
                response = send(body, key)
                if (response["result"] not in ("stored", "duplicate")
                        or millis(response["completed"]) != millis(snapshot["completed"])):
                    raise ValueError("Unexpected acknowledgement")
                receipt["result"] = response["result"]
                break
            except HTTPError as exc:
                if exc.code < 500 or attempt:
                    raise
            except (OSError, TimeoutError):
                if attempt:
                    raise
            time.sleep(2)
    except Exception as exc:
        # Do not print remote text, request headers or private report content.
        receipt["reason"] = type(exc).__name__
        if isinstance(exc, HTTPError):
            receipt["http"] = exc.code
    health.write(local / "status-receipt.json", receipt)
    return receipt["result"]


if __name__ == "__main__":
    os.umask(0o077)
    with health.verified_snapshot() as (local, snapshot):
        result = sync(local, snapshot)
        print("Status only", snapshot["completed"], result)
        sys.exit(0 if result in ("stored", "duplicate") else 1)
