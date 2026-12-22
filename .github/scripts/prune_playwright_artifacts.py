#!/usr/bin/env python3
"""Delete old Playwright Actions artifacts, keeping only what is still useful.

playwright-report: the newest unexpired artifact (PR HTML). No new runs upload
one; this only drops the 30-day backlog down to a single file.
playwright-qa-report: none. The QA HTML is already on the VPS.

A failure exits non-zero. The shell wrapper turns that into a warning so the
test job stays green. This file never prints the token or artifact bytes.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

# keep == how many of that exact name survive. Anything else is refused.
KEEP = {
    "playwright-report": 1,
    "playwright-qa-report": 0,
}

REPO_RE = re.compile(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")
PAGE_LIMIT = 50


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError(f"refusing redirect ({code})")


def api_base() -> str:
    raw = os.environ.get("GITHUB_API", "https://api.github.com").rstrip("/")
    parsed = urllib.parse.urlparse(raw)
    allowed_local = parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost") and parsed.port
    allowed_github = parsed.scheme == "https" and parsed.hostname == "api.github.com" and parsed.port is None
    if parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path not in ("",):
        raise SystemExit("GITHUB_API is not api.github.com or a local test server. Not calling it.")
    if not (allowed_local or allowed_github):
        raise SystemExit("GITHUB_API is not api.github.com or a local test server. Not calling it.")
    return raw


def rank(artifacts: list[dict]) -> list[dict]:
    """Newest unexpired first, then newest expired. Higher id breaks a timestamp tie."""

    def key(item: dict) -> tuple:
        return (item.get("created_at") or "", int(item["id"]))

    fresh = [item for item in artifacts if not item.get("expired")]
    stale = [item for item in artifacts if item.get("expired")]
    fresh.sort(key=key, reverse=True)
    stale.sort(key=key, reverse=True)
    return fresh + stale


def choose_deletions(artifacts: list[dict], keep: int) -> list[dict]:
    if keep < 0:
        raise ValueError("keep must be >= 0")
    ranked = rank(artifacts)
    return ranked[keep:]


def usable(item: dict, name: str) -> bool:
    if item.get("name") != name:
        return False
    try:
        int(item["id"])
    except (KeyError, TypeError, ValueError):
        return False
    return True


def _opener() -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(NoRedirect)


def request_json(url: str, token: str, method: str = "GET") -> tuple[int, dict | None]:
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "litoral-artifact-prune",
    }
    req = urllib.request.Request(url, headers=headers, method=method)
    try:
        with _opener().open(req, timeout=60) as resp:
            status = resp.status
            body = resp.read()
    except urllib.error.HTTPError as exc:
        # Do not include the body: an error page must not be logged.
        return exc.code, None
    if method == "DELETE":
        return status, None
    if not body:
        return status, {}
    return status, json.loads(body.decode("utf-8"))


def list_artifacts(api: str, repo: str, token: str, name: str) -> list[dict]:
    found: list[dict] = []
    for page in range(1, PAGE_LIMIT + 1):
        query = urllib.parse.urlencode({"name": name, "per_page": 100, "page": page})
        url = f"{api}/repos/{repo}/actions/artifacts?{query}"
        status, payload = request_json(url, token)
        if status != 200 or payload is None:
            raise SystemExit(f"GitHub API answered HTTP {status} while listing {name}.")
        batch = payload.get("artifacts") or []
        if not isinstance(batch, list):
            raise SystemExit(f"GitHub API returned an unexpected artifact list for {name}.")
        for item in batch:
            if not isinstance(item, dict) or not usable(item, name):
                continue
            found.append(item)
        if len(batch) < 100:
            return found
    raise SystemExit(f"Too many artifact pages while listing {name}.")


def delete_artifact(api: str, repo: str, token: str, name: str, artifact_id: int) -> None:
    url = f"{api}/repos/{repo}/actions/artifacts/{artifact_id}"
    status, _payload = request_json(url, token, method="DELETE")
    if status == 404:
        print(f"{name}: artifact {artifact_id} was already gone.")
        return
    if status not in (200, 204):
        raise SystemExit(f"GitHub API answered HTTP {status} while deleting {name} artifact {artifact_id}.")
    print(f"{name}: deleted artifact {artifact_id}.")


def prune() -> None:
    token = os.environ.get("GH_TOKEN", "")
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    if not token or not repo:
        raise SystemExit("GH_TOKEN and GITHUB_REPOSITORY are required.")
    if token.startswith("http://") or token.startswith("https://") or "\n" in token:
        raise SystemExit("GH_TOKEN does not look like a token. The value was not printed.")
    if not REPO_RE.fullmatch(repo):
        raise SystemExit("GITHUB_REPOSITORY is not owner/name.")
    api = api_base()
    for name, keep in KEEP.items():
        artifacts = list_artifacts(api, repo, token, name)
        doomed = choose_deletions(artifacts, keep)
        print(f"{name}: found {len(artifacts)}, keeping {min(keep, len(artifacts))}, deleting {len(doomed)}.")
        for item in doomed:
            if item.get("name") != name:
                raise SystemExit(f"Refusing to delete an artifact that is not {name}.")
            delete_artifact(api, repo, token, name, int(item["id"]))


def self_test() -> None:
    fresh = [
        {"id": 1, "name": "playwright-report", "created_at": "2026-01-01T00:00:00Z", "expired": False},
        {"id": 2, "name": "playwright-report", "created_at": "2026-02-01T00:00:00Z", "expired": False},
        {"id": 3, "name": "playwright-report", "created_at": "2026-03-01T00:00:00Z", "expired": False},
    ]
    doomed = choose_deletions(fresh, 1)
    assert [item["id"] for item in doomed] == [2, 1], doomed
    tied = [
        {"id": 5, "name": "playwright-report", "created_at": "2026-01-01T00:00:00Z", "expired": False},
        {"id": 9, "name": "playwright-report", "created_at": "2026-01-01T00:00:00Z", "expired": False},
    ]
    assert [item["id"] for item in choose_deletions(tied, 1)] == [5]
    expired_newer = fresh + [
        {"id": 99, "name": "playwright-report", "created_at": "2026-12-01T00:00:00Z", "expired": True}
    ]
    assert [item["id"] for item in choose_deletions(expired_newer, 1)] == [2, 1, 99]
    assert [item["id"] for item in choose_deletions(fresh, 0)] == [3, 2, 1]
    assert choose_deletions(fresh, 10) == []
    assert usable({"id": "nope", "name": "playwright-report"}, "playwright-report") is False
    assert usable({"id": 4, "name": "supabase-backup"}, "playwright-report") is False

    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    import threading

    deleted: list[int] = []
    listed: list[str] = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path != "/repos/fertavora/litoral-beach-web/actions/artifacts":
                self.send_response(404)
                self.end_headers()
                return
            query = urllib.parse.parse_qs(parsed.query)
            name = (query.get("name") or [""])[0]
            listed.append(name)
            page = int((query.get("page") or ["1"])[0])
            if name == "playwright-report":
                # Two pages: 100 older artifacts, then the one we keep.
                if page == 1:
                    artifacts = [
                        {
                            "id": 1000 + i,
                            "name": name,
                            "created_at": f"2026-01-01T00:{i:02d}:00Z" if i < 60 else "2026-01-01T00:00:00Z",
                            "expired": False,
                            "size_in_bytes": 10,
                        }
                        for i in range(100)
                    ]
                elif page == 2:
                    artifacts = [
                        {
                            "id": 5000,
                            "name": name,
                            "created_at": "2026-12-10T00:00:00Z",
                            "expired": False,
                            "size_in_bytes": 10,
                        },
                        {
                            "id": 9,
                            "name": "supabase-backup",
                            "created_at": "2026-12-15T00:00:00Z",
                            "expired": False,
                        },
                    ]
                else:
                    artifacts = []
            elif name == "playwright-qa-report":
                artifacts = [
                    {"id": 7, "name": name, "created_at": "2026-11-01T00:00:00Z", "expired": False},
                    {"id": 8, "name": name, "created_at": "2026-12-01T00:00:00Z", "expired": False},
                ] if page == 1 else []
            else:
                self.send_response(400)
                self.end_headers()
                return
            body = json.dumps({"artifacts": artifacts}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_DELETE(self):
            prefix = "/repos/fertavora/litoral-beach-web/actions/artifacts/"
            if not self.path.startswith(prefix):
                self.send_response(404)
                self.end_headers()
                return
            artifact_id = int(self.path[len(prefix):])
            if artifact_id == 8:
                self.send_response(404)
                self.end_headers()
                return
            deleted.append(artifact_id)
            self.send_response(204)
            self.end_headers()

        def log_message(self, fmt, *args):
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    host, port = server.server_address
    token = "ghs_testtoken_should_not_appear"
    env = os.environ.copy()
    env.update(
        {
            "GH_TOKEN": token,
            "GITHUB_REPOSITORY": "fertavora/litoral-beach-web",
            "GITHUB_API": f"http://{host}:{port}",
        }
    )
    import subprocess

    proc = subprocess.run(
        [sys.executable, __file__],
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )
    server.shutdown()
    combined = proc.stdout + proc.stderr
    assert proc.returncode == 0, combined
    assert token not in combined
    assert "supabase-backup" not in listed
    assert set(listed) == {"playwright-report", "playwright-qa-report"}
    # Page 1 has ids 1000..1099. Page 2 id 5000 is the newest and must stay.
    # supabase-backup id 9 must not be deleted. QA id 7 is deleted; id 8 is 404.
    assert 5000 not in deleted
    assert 9 not in deleted
    assert 7 in deleted
    assert 8 not in deleted
    assert 1000 in deleted and 1099 in deleted
    assert len(deleted) == 101  # 100 old reports + one QA artifact

    bad = subprocess.run(
        [sys.executable, __file__],
        env={**env, "GITHUB_API": "https://example.com"},
        text=True,
        capture_output=True,
        check=False,
    )
    assert bad.returncode != 0
    assert token not in (bad.stdout + bad.stderr)
    assert "example.com" in (bad.stdout + bad.stderr) or "Not calling it" in (bad.stdout + bad.stderr)

    print("prune_playwright_artifacts self-test ok")


def main() -> None:
    if len(sys.argv) == 2 and sys.argv[1] == "--self-test":
        self_test()
        return
    if len(sys.argv) != 1:
        raise SystemExit("usage: prune_playwright_artifacts.py [--self-test]")
    prune()


if __name__ == "__main__":
    main()
