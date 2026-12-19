"""Manually publish a verified Aeris release. Uses only Python, curl and gh."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
import zipfile

ROOT = Path(__file__).resolve().parents[2]
REPO = "impulseeee/mydive"
PROJECT = f"https://github.com/{REPO}"
API = f"repos/{REPO}"
PLAN = json.loads(Path(__file__).with_name("plan.json").read_text())
VERSION = PLAN["version"]
TAG = f"v{VERSION}"
FILES = PLAN["assets"]
PLATFORMS = ("Windows-x64", "Windows-arm64", "macOS-arm64", "macOS-x64")
SUMS = "Aeris-SHA256.txt"
RAW = f"https://raw.githubusercontent.com/{REPO}/{PLAN['inputs_commit']}"
PUBLIC = f"{PROJECT}/releases/download/{TAG}"
RELEASE = f"{API}/releases/{PLAN['release_id']}"
OUT = ROOT / "release" / TAG


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def filename(kind):
    return f"Aeris-{VERSION}-{kind}.zip"


def validate_plan():
    require(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", VERSION), "Invalid version")
    require(json.loads((ROOT / "package.json").read_text())["version"] == VERSION,
            "package.json and plan.json disagree")
    require(os.environ.get("GITHUB_REPOSITORY", REPO) == REPO, "Unexpected repository")
    require(set(FILES) == {filename(k) for k in (*PLATFORMS, "Source", "Web")} | {SUMS},
            "Expected exactly six archives and their checksum list")
    for commit in ("commit", "inputs_commit"):
        require(re.fullmatch("[0-9a-f]{40}", PLAN[commit]), "Pin a full Git commit")
    for item in FILES.values():
        require(re.fullmatch("[0-9a-f]{64}", item["sha256"]) and 0 < item["size"] < 2**31,
                "Invalid file size or SHA-256")


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def check_file(path, spec):
    require(not path.is_symlink() and path.is_file() and path.stat().st_size == spec["size"],
            f"Missing or incomplete: {path.name}")
    require(sha(path) == spec["sha256"], f"SHA-256 mismatch: {path.name}")


def download(url, path, max_size):
    # Do not pass the release token to curl, including on CDN redirects.
    env = {k: v for k, v in os.environ.items() if k not in ("GH_TOKEN", "GITHUB_TOKEN")}
    subprocess.run(["curl", "-q", "--fail", "--silent", "--show-error", "--location",
                    "--proto", "=https", "--proto-redir", "=https", "--max-redirs", "6",
                    "--connect-timeout", "25", "--max-time", "600", "--retry", "3",
                    "--max-filesize", str(max_size), "--output", str(path), url],
                   env=env, check=True)


def assemble(record, base, delta, target):
    # The pinned manifest describes byte ranges, never executable instructions.
    with base.open("rb") as original, delta.open("rb") as patch, target.open("wb") as output:
        for source, offset, count in record["blocks"]:
            require(source in (0, 1) and offset >= 0 and count > 0, "Invalid range")
            require(output.tell() + count <= record["result"]["size"], "Excess output")
            src = (original, patch)[source]
            src.seek(offset)
            while count:
                data = src.read(min(count, 1024 * 1024))
                require(data, "Incomplete input range")
                output.write(data)
                count -= len(data)
    check_file(target, record["result"])


def desktop(platform, record, tmp, dest):
    old, patch, result = (record[k] for k in ("original", "patch", "result"))
    require(result["name"] == filename(platform)
            and result["sha256"] == FILES[dest.name]["sha256"]
            and result["size"] == FILES[dest.name]["size"], "Unapproved desktop package")
    m = re.fullmatch(r"Aeris-([0-9]+\.[0-9]+\.[0-9]+)-" + re.escape(platform) + r"\.zip",
                     old["name"])
    require(m and patch["name"] == platform + ".bin", "Unexpected input names")
    base_path, delta = tmp / old["name"], tmp / patch["name"]
    download(f"{PROJECT}/releases/download/v{m[1]}/{old['name']}", base_path, old["size"])
    check_file(base_path, old)
    download(f"{RAW}/upgrade/{patch['name']}", delta, patch["size"])
    check_file(delta, patch)
    assemble(record, base_path, delta, dest)


def checksums():
    return "".join(f"{FILES[name]['sha256']}  {name}\n" for name in sorted(FILES) if name != SUMS)


def prepare():
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        index = Path(tmp) / "blocks.json"
        download(f"{RAW}/upgrade/blocks.json", index, 1024 * 1024)
        require(sha(index) == PLAN["blocks_sha256"], "Unexpected block manifest")
        records = json.loads(index.read_text())
    for kind in ("Source", "Web", *PLATFORMS):
        name = filename(kind)
        print("Preparing", name, flush=True)
        with tempfile.TemporaryDirectory(dir=OUT) as tmp:
            path = Path(tmp) / name
            if kind == "Source":
                download(f"{RAW}/upgrade/Aeris-{VERSION}-Source-Pages.zip", path, FILES[name]["size"])
            elif kind == "Web":
                download(f"{RAW}/download/{name}", path, FILES[name]["size"])
            else:
                desktop(kind, records[kind], Path(tmp), path)
            check_file(path, FILES[name])
            with zipfile.ZipFile(path) as archive:
                require(archive.testzip() is None, f"ZIP error: {name}")
                if kind == "Source":
                    require(archive.comment.decode() == PLAN["commit"], "Wrong source revision")
            path.replace(OUT / name)
        print("Verified", name, FILES[name]["sha256"], flush=True)
    (OUT / SUMS).write_bytes(checksums().encode())
    check_file(OUT / SUMS, FILES[SUMS])


def api(path, *args):
    return json.loads(subprocess.check_output(["gh", "api", path, *args], text=True))


def release():
    data = api(RELEASE)
    require(data["tag_name"] == TAG and data["id"] == PLAN["release_id"]
            and not data["draft"] and not data["prerelease"]
            and data["html_url"] == f"{PROJECT}/releases/tag/{TAG}", "Wrong release")
    return data


def validate_assets(data):
    names = set()
    for asset in data["assets"]:
        name = asset["name"]
        if name not in FILES:
            continue
        spec = FILES[name]
        require(name not in names and asset["state"] == "uploaded"
                and asset["size"] == spec["size"] and asset["digest"] == "sha256:" + spec["sha256"]
                and asset["browser_download_url"] == f"{PUBLIC}/{name}",
                f"Conflicting asset: {name}. Refusing to overwrite.")
        names.add(name)
    return names


def download_all():
    for name, metadata in FILES.items():
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / name
            download(f"{PUBLIC}/{name}", target, metadata["size"])
            check_file(target, metadata)
            print("Public download verified", name, flush=True)


def publish():
    for name, spec in FILES.items():
        check_file(OUT / name, spec)
    require(api(f"{API}/git/ref/tags/{TAG}")["object"]["sha"] == PLAN["commit"], "Tag moved")
    notes = (ROOT / "docs/RELEASE.md").read_text().strip()
    require(all(f"{PUBLIC}/{name}" in notes for name in FILES), "Missing direct links in notes")
    data = release()
    present = validate_assets(data)
    for name in FILES:
        if name in present:
            print("Already verified", name, flush=True)
            continue
        require(not data.get("immutable"), "Immutable release")
        print("Uploading", name, flush=True)
        # A network error may occur after GitHub accepted the file. Always check before retrying.
        result = subprocess.run(["gh", "release", "upload", TAG, str(OUT / name), "--repo", REPO])
        for delay in (0, 2, 5):
            if delay:
                time.sleep(delay)
            data = release()
            present = validate_assets(data)
            if name in present:
                break
        if name not in present:
            result.check_returncode()
            raise RuntimeError(f"Missing uploaded file: {name}")
    require(present == set(FILES), "Incomplete release")
    download_all()
    data = release()
    require(validate_assets(data) == set(FILES), "Assets changed while verifying")
    body = (data.get("body") or "").replace("\r", "").strip()
    if body != notes:
        require(hashlib.sha256(body.encode()).hexdigest() == PLAN["original_notes_sha256"],
                "Release notes changed. Keeping the maintainer's edits.")
        api(RELEASE, "--method", "PATCH", "-f", "body=" + notes)
        require(release()["body"].replace("\r", "").strip() == notes, "Notes update failed")
    print("Verified all seven release assets:", data["html_url"], flush=True)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
            summary.write(f"## [Aeris {TAG}]({data['html_url']})\n\n")
            for name in FILES:
                summary.write(f"- [{name}]({PUBLIC}/{name}) — SHA-256 verified\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["prepare", "publish", "verify"])
    validate_plan()
    {"prepare": prepare, "publish": publish, "verify": download_all}[parser.parse_args().command]()
