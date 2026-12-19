"""Offline safety checks for the release tool. Never perform real uploads."""
import copy
import hashlib
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import publish as p


class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.data = {
            "tag_name": p.TAG, "id": p.PLAN["release_id"], "assets": [],
            "draft": False, "prerelease": False, "immutable": False,
            "body": "old notes", "html_url": f"{p.PROJECT}/releases/tag/{p.TAG}",
        }
        self.notes = "\n".join(f"{p.PUBLIC}/{name}" for name in p.FILES)
        (self.root / "docs").mkdir()
        (self.root / "docs/RELEASE.md").write_text(self.notes)
        self.commit = p.PLAN["commit"]
        self.events = []
        self.use(patch.object(p, "ROOT", self.root))
        self.use(patch.object(p, "OUT", self.root))
        self.use(patch.object(p, "api", side_effect=self.fake_api))
        self.use(patch.object(p, "download_all", side_effect=lambda: self.events.append("downloaded")))
        self.use(patch.object(p, "check_file"))
        self.use(patch.object(p.subprocess, "run", side_effect=self.upload))
        self.use(patch.dict(p.os.environ, {"GITHUB_STEP_SUMMARY": ""}))
        self.use(patch.dict(p.PLAN, {"original_notes_sha256": hashlib.sha256(b"old notes").hexdigest()}))

    def use(self, stub):
        self.addCleanup(stub.stop)
        return stub.start()

    def fake_api(self, path, *args):
        if path == f"{p.API}/git/ref/tags/{p.TAG}":
            return {"object": {"sha": self.commit}}
        self.assertEqual(path, p.RELEASE)
        if args:
            self.assertEqual(args, ("--method", "PATCH", "-f", "body=" + self.notes))
            self.assertEqual(self.events[-1], "downloaded")
            self.events.append("updated")
            self.data["body"] = self.notes
        return copy.deepcopy(self.data)

    def insert(self, name):
        spec = p.FILES[name]
        self.data["assets"].append({
            "state": "uploaded", "name": name, "size": spec["size"],
            "digest": "sha256:" + spec["sha256"], "browser_download_url": f"{p.PUBLIC}/{name}",
        })

    def upload(self, args):
        name = Path(args[4]).name
        self.assertEqual(args, ["gh", "release", "upload", p.TAG, str(self.root / name), "--repo", p.REPO])
        self.assertNotIn(name, {f["name"] for f in self.data["assets"]})
        self.insert(name)
        self.events.append(name)
        return subprocess.CompletedProcess(args, 0)

    def test_upload_and_rerun(self):
        p.publish()
        self.assertEqual(self.events, [*p.FILES, "downloaded", "updated"])
        self.events.clear()
        p.publish()
        self.assertEqual(self.events, ["downloaded"])

    def test_resume_keeps_other_assets(self):
        self.data["assets"].append({"name": "unrelated.txt"})
        self.insert(p.SUMS)
        p.publish()
        self.assertNotIn(p.SUMS, self.events)
        self.assertEqual(len(self.data["assets"]), 8)

    def test_same_name_different_content_aborts_before_writing(self):
        self.insert(p.SUMS)
        self.data["assets"][0]["digest"] = "sha256:changed"
        with self.assertRaisesRegex(ValueError, "Conflicting"):
            p.publish()
        self.assertEqual(self.events, [])

    def test_wrong_tag_commit_stops_before_upload(self):
        self.commit = "0" * 40
        with self.assertRaisesRegex(ValueError, "Tag moved"):
            p.publish()
        self.assertEqual(self.events, [])

    def test_edited_notes_not_overwritten(self):
        self.data["body"] = "maintainer text"
        with self.assertRaisesRegex(ValueError, "notes changed"):
            p.publish()
        self.assertNotIn("updated", self.events)

    def test_failed_download_does_not_publish_links(self):
        p.download_all.side_effect = RuntimeError("unavailable")
        with self.assertRaisesRegex(RuntimeError, "unavailable"):
            p.publish()
        self.assertEqual(self.data["body"], "old notes")


class AssemblyTests(unittest.TestCase):
    def test_valid_and_invalid_ranges(self):
        with tempfile.TemporaryDirectory() as tmp:
            src, diff, dest = (Path(tmp) / n for n in ("src", "diff", "dest"))
            src.write_bytes(b"abcde")
            diff.write_bytes(b"X")
            record = {"blocks": [[0, 0, 2], [1, 0, 1], [0, 3, 2]],
                      "result": {"size": 5, "sha256": hashlib.sha256(b"abXde").hexdigest()}}
            p.assemble(record, src, diff, dest)
            self.assertEqual(dest.read_bytes(), b"abXde")
            for item in [[1, 1000, 1], [2, 0, 1], [0, -1, 1], [0, 0, 8]]:
                record["blocks"] = [item]
                with self.assertRaises(ValueError):
                    p.assemble(record, src, diff, dest)


if __name__ == "__main__":
    unittest.main()
