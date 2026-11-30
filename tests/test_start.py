"""Exercise shell orchestration without network, real git, builds or commits."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class StartTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name)
        shutil.copy2(ROOT / "start.sh", self.path / "start.sh")
        self.db = self.path / "hillen_league.db"
        self.db.write_bytes(b"Current database")
        self.output = self.path / "outputs"
        self.summary = self.path / "summary"
        self.env = {
            **os.environ,
            "PATH": str(self.path) + os.pathsep + os.environ["PATH"],
            "GITHUB_OUTPUT": str(self.output),
            "GITHUB_STEP_SUMMARY": str(self.summary),
        }
        python = self.path / "python3"
        python.write_text(f"#!{sys.executable}\n" + '''import json, os, pathlib, sys

command, *args = sys.argv[1:]
changed = os.environ["MOCK_REFRESH_CHANGED"] == "1"

def argument(flag):
    return pathlib.Path(args[args.index(flag) + 1])

if command in ("-c", "-"):
    os.execv(sys.executable, [sys.executable, command, *args])
elif command == "scraper.py":
    if changed:
        argument("--db").write_bytes(b"Updated database")
    argument("--result-file").write_text(json.dumps({
        "changed": changed, "retained_divisions": [{"season": 33, "group": 14}],
        "requests_by_page": {}, "cache_hits_by_page": {}, "detail_policy": {},
    }))
elif command == "server.py" and changed:
    assert argument("--db").read_bytes() == b"Updated database"
elif command != "refresh_diff.py":
    raise SystemExit(f"Unexpected command: {command}")
''')
        python.chmod(0o755)
        for command in ("git", "npm"):
            stub = self.path / command
            stub.write_text(f"#!/bin/sh\necho 'Unexpected {command} operation' >&2\nexit 99\n")
            stub.chmod(0o755)
        scripts = self.path / "scripts"
        scripts.mkdir()
        (scripts / "verify_export.sh").write_text("exit 42\n")

    def run_refresh(self, changed, *args):
        return subprocess.run(
            ["bash", str(self.path / "start.sh"), *args],
            env={**self.env, "MOCK_REFRESH_CHANGED": str(int(changed))},
            capture_output=True, text=True,
        )

    def test_unchanged_refresh_skips_build_and_all_git_operations(self):
        result = self.run_refresh(False, "--install-dashboard")
        self.assertEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertRegex(self.output.read_text(), r"^checked_at=\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} HKT\nchanged=false\n$")
        self.assertIn("skipping build, commit and deployment", result.stdout)
        self.assertIn("### Partial refresh", self.summary.read_text())
        self.assertIn("season 33, division 14", self.summary.read_text())

    def test_failed_export_verification_keeps_previous_database(self):
        result = self.run_refresh(True)
        self.assertEqual(42, result.returncode, result.stdout + result.stderr)
        self.assertEqual(b"Current database", self.db.read_bytes())
        self.assertNotIn("changed=", self.output.read_text())
        self.assertEqual([], list(self.path.glob(".hillen-refresh-*")))


if __name__ == "__main__":
    unittest.main()
