#!/usr/bin/env python3
"""Deploy the Mural relay Worker via the Cloudflare API (no wrangler needed).
Uses the registered custom.cloudflare credential via surrogate exchange."""
import json, sys, uuid, urllib.request, urllib.error

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

API = "https://api.cloudflare.com/client/v4"
ALLOWED = ["api.cloudflare.com"]
ACCOUNT = "1a5a4cd7af474807e1c9b1f9d29f4867"
SCRIPT = "mural-relay"

def call(method, path, body=None, content_type=None):
    req = urllib.request.Request(API + path, method=method)
    add_surrogate_to_request(req, "custom.cloudflare", allowed_hosts=ALLOWED)
    if content_type:
        req.add_header("Content-Type", content_type)
    try:
        with urllib.request.urlopen(req, data=body, timeout=120) as r:
            return r.status, read_json_response(r)
    except urllib.error.HTTPError as e:
        try:
            return e.code, read_json_response(e)
        except Exception:
            return e.code, {"raw": e.read()[:500].decode("utf-8", "replace")}

def main():
    # 1. workers.dev subdomain for the account
    st, r = call("GET", f"/accounts/{ACCOUNT}/workers/subdomain")
    print("subdomain GET", st, json.dumps(r.get("result") or r.get("errors"))[:300])
    sub = (r.get("result") or {}).get("subdomain")

    # 2. upload script (multipart: metadata + module)
    code = open("worker.js", "rb").read()
    metadata = {
        "main_module": "worker.js",
        "compatibility_date": "2024-11-01",
        "bindings": [
            {"type": "durable_object_namespace", "name": "MURAL_ROOM", "class_name": "MuralRoom"}
        ],
        "migrations": {"new_tag": "v1", "new_sqlite_classes": ["MuralRoom"]},
    }
    boundary = "----mural" + uuid.uuid4().hex
    parts = []
    parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"metadata\"\r\nContent-Type: application/json\r\n\r\n".encode()
                 + json.dumps(metadata).encode() + b"\r\n")
    parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"worker.js\"; filename=\"worker.js\"\r\nContent-Type: application/javascript+module\r\n\r\n".encode()
                 + code + b"\r\n")
    parts.append(f"--{boundary}--\r\n".encode())
    body = b"".join(parts)
    st, r = call("PUT", f"/accounts/{ACCOUNT}/workers/scripts/{SCRIPT}", body,
                 f"multipart/form-data; boundary={boundary}")
    print("script PUT", st, json.dumps(r.get("result") or r.get("errors"))[:600])
    if not r.get("success"):
        sys.exit(1)

    # 3. enable workers.dev route
    st, r = call("PUT", f"/accounts/{ACCOUNT}/workers/scripts/{SCRIPT}/subdomain",
                 json.dumps({"enabled": True}).encode(), "application/json")
    print("subdomain enable", st, json.dumps(r.get("result") or r.get("errors"))[:300])

    if sub:
        print(f"RELAY_URL wss://{SCRIPT}.{sub}.workers.dev")

if __name__ == "__main__":
    main()
