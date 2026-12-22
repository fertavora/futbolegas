#!/usr/bin/env bash
# Download the latest successful supabase-backup artifact into ./backups.
# Prints the run id and the file size. Does not print the token or the dump.
set -euo pipefail

if [[ -z "${GH_TOKEN:-}" || -z "${GITHUB_REPOSITORY:-}" ]]; then
  echo "GH_TOKEN and GITHUB_REPOSITORY are required." >&2
  exit 1
fi
if ! command -v python3 >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1; then
  echo "python3 and curl are required to download the supabase-backup artifact." >&2
  exit 1
fi

mkdir -p backups
python3 - <<'PY'
import json, os, urllib.request
from pathlib import Path

token = os.environ["GH_TOKEN"]
repo = os.environ["GITHUB_REPOSITORY"]
api = f"https://api.github.com/repos/{repo}"
headers = {
    "Authorization": f"Bearer {token}",
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "litoral-qa-deploy",
}

def get_json(url):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.load(resp)

runs = get_json(
    f"{api}/actions/workflows/supabase-backup.yml/runs?status=success&per_page=1"
)
workflow_runs = runs.get("workflow_runs") or []
if not workflow_runs:
    raise SystemExit("No successful run of supabase-backup.yml found.")
run_id = workflow_runs[0]["id"]
artifacts = get_json(f"{api}/actions/runs/{run_id}/artifacts?per_page=100")
match = [
    item
    for item in artifacts.get("artifacts") or []
    if item.get("name") == "supabase-backup" and not item.get("expired")
]
if len(match) != 1:
    raise SystemExit(
        f"Run {run_id} does not have one unexpired supabase-backup artifact."
    )
Path("backups/artifact.ids").write_text(
    f"{run_id}\n{match[0]['id']}\n", encoding="utf-8"
)
print(f"Using supabase-backup artifact from run {run_id}")
PY

artifact_id="$(sed -n '2p' backups/artifact.ids)"
rm -f backups/artifact.ids
if ! [[ "$artifact_id" =~ ^[0-9]+$ ]]; then
  echo "Artifact id was not numeric. Refusing to download." >&2
  exit 1
fi

curl -fsSL \
  -H "Authorization: Bearer ${GH_TOKEN}" \
  -H "Accept: application/vnd.github+json" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  -o backups/artifact.zip \
  "https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/artifacts/${artifact_id}/zip"

python3 - <<'PY'
import zipfile
from pathlib import Path

archive = zipfile.ZipFile("backups/artifact.zip")
names = [
    name
    for name in archive.namelist()
    if name.endswith("supabase-backup.dump") and not name.endswith("/")
]
if len(names) != 1:
    raise SystemExit("The artifact did not contain exactly one supabase-backup.dump.")
target = Path("backups/supabase-backup.dump")
target.write_bytes(archive.read(names[0]))
if target.stat().st_size == 0:
    raise SystemExit("supabase-backup.dump is empty.")
print(
    f"Downloaded supabase-backup.dump ({target.stat().st_size} bytes). Contents were not logged."
)
PY
rm -f backups/artifact.zip
