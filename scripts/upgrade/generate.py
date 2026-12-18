"""Build the static update page from verified release archives, without extraction."""

import argparse
import hashlib
import json
import mmap
import shutil
import struct
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PLATFORMS = ("macOS-arm64", "macOS-x64", "Windows-x64", "Windows-arm64")
MIN_BLOCK = 512


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def hash_file(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def payload_start(data, entry):
    """Skip a ZIP local header, file name and variable-length extra fields."""
    pos = entry.header_offset
    require(data[pos : pos + 4] == b"PK\x03\x04", "Invalid ZIP header")
    name, extra = struct.unpack_from("<HH", data, pos + 26)
    start = pos + 30 + name + extra
    require(start + entry.compress_size <= len(data), "Truncated entry")
    return start


def common_bytes(left, right, limit, reverse=False):
    """Find identical prefixes or suffixes of two compressed file entries."""
    lo, hi = 0, limit + 1
    while hi - lo > 1:
        mid = (hi + lo) // 2
        same = left[-mid:] == right[-mid:] if reverse else left[:mid] == right[:mid]
        if same:
            lo = mid
        else:
            hi = mid
    return lo


def copy_ranges(source, target, original, updated):
    index = {entry.filename: entry for entry in original.infolist()}
    for item in updated.infolist():
        old = index.get(item.filename)
        if old is None or min(old.compress_size, item.compress_size) < MIN_BLOCK:
            continue
        start = payload_start(source, old)
        dest = payload_start(target, item)
        left = source[start : start + old.compress_size]
        right = target[dest : dest + item.compress_size]
        if left == right:
            yield dest, start, len(right)
            continue
        width = min(len(left), len(right))
        front = common_bytes(left, right, width)
        back = common_bytes(left, right, width - front, reverse=True)
        if front >= MIN_BLOCK:
            yield dest, start, front
        if back >= MIN_BLOCK:
            yield dest + len(right) - back, start + len(left) - back, back


def generate(source, target, original, updated, target_hash):
    # A record is [source (0=original, 1=patch), byte offset, byte length].
    # New ZIP headers and the central directory are preserved verbatim.
    patch = bytearray()
    blocks = []
    cursor = 0
    for dest, start, length in sorted(copy_ranges(source, target, original, updated)):
        require(dest >= cursor, "Overlapping ZIP entries")
        if dest > cursor:
            blocks.append([1, len(patch), dest - cursor])
            patch.extend(target[cursor:dest])
        blocks.append([0, start, length])
        cursor = dest + length
    if len(target) > cursor:
        blocks.append([1, len(patch), len(target) - cursor])
        patch.extend(target[cursor:])
    require(len(patch) < 32 * 1024 * 1024 and len(blocks) < 2000, "Patch too large")
    require(sum(row[2] for row in blocks) == len(target), "Unexpected result length")
    check = hashlib.sha256()
    for kind, pos, length in blocks:
        data = source if kind == 0 else memoryview(patch)
        check.update(data[pos : pos + length])
    require(check.hexdigest() == target_hash, "Reconstructed ZIP hash mismatch")
    return patch, blocks


def entry(path, digest):
    return {"name": path.name, "size": path.stat().st_size, "sha256": digest}


def build_one(platform, args, expected, previous=False):
    version = "1.1.0" if previous else "1.0.0"
    directory = args.previous if previous else args.original
    base = directory / f"Aeris-{version}-{platform}.zip"
    new = args.updated / f"Aeris-1.2.0-{platform}.zip"
    with (
        base.open("rb") as first,
        new.open("rb") as second,
        zipfile.ZipFile(first) as original,
        zipfile.ZipFile(second) as updated,
        mmap.mmap(first.fileno(), 0, access=mmap.ACCESS_READ) as source,
        mmap.mmap(second.fileno(), 0, access=mmap.ACCESS_READ) as target,
    ):
        require(sha(source) == expected[base.name], f"Wrong input file: {base.name}")
        require(sha(target) == expected[new.name], f"Wrong input file: {new.name}")
        patch, blocks = generate(
            memoryview(source), memoryview(target), original, updated, expected[new.name]
        )
    path = args.output / (platform + ("-from-1.1.0" if previous else "") + ".bin")
    path.write_bytes(patch)
    print(platform, version, len(patch), "bytes verified")
    return {
        "original": entry(base, expected[base.name]),
        "patch": entry(path, sha(patch)),
        "result": entry(new, expected[new.name]),
        "blocks": blocks,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path, help="Directory with the original 1.0.0 ZIPs")
    parser.add_argument("updated", type=Path, help="Directory with the complete 1.2.0 ZIPs")
    parser.add_argument("output", type=Path, help="Destination for the upgrade page")
    parser.add_argument("--archives", type=Path, help="Directory with web and source ZIPs")
    parser.add_argument("--previous", type=Path, help="Also support verified 1.1.0 desktop ZIPs")
    args = parser.parse_args()
    require(args.output.resolve() != HERE, "Use a separate output directory")
    args.output.mkdir(exist_ok=True, parents=True)
    expected = json.loads((HERE / "desktop-hashes.json").read_text(encoding="utf-8"))
    records = {key: build_one(key, args, expected) for key in PLATFORMS}
    if args.previous:
        for key, record in records.items():
            record["alternate"] = build_one(key, args, expected, previous=True)
    data = json.dumps(records, separators=(",", ":")) + "\n"
    (args.output / "blocks.json").write_bytes(data.encode("utf-8"))
    for name in ["index.html", "upgrade.js", "upgrade.css"]:
        shutil.copyfile(HERE / name, args.output / name)
    sums = {r["result"]["name"]: r["result"]["sha256"] for r in records.values()}
    if args.archives:
        for kind in ["Web", "Source"]:
            name = f"Aeris-1.2.0-{kind}-Pages.zip"
            src = args.archives / name
            with zipfile.ZipFile(src) as z:
                require(z.testzip() is None, f"Invalid archive: {name}")
            shutil.copyfile(src, args.output / name)
            sums[name] = hash_file(args.output / name)
    inventory = "".join(f"{sums[name]}  {name}\n" for name in sorted(sums))
    (args.output / "Aeris-SHA256.txt").write_bytes(inventory.encode("utf-8"))


if __name__ == "__main__":
    main()
