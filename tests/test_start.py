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
    def test_unchanged_refresh_skips_build_and_all_git_operations(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            shutil.copy2(ROOT / "start.sh", path / "start.sh")
            (path / "hillen_league.db").write_bytes(b"Current database")
            executable = path / "python3"
            executable.write_text(f"#!{sys.executable}\n" + '''import json, os, pathlib, sys
args = sys.argv[1:]
if args[0] == "-c":
    os.execv(sys.executable, [sys.executable] + args)
elif args[0] == "scraper.py":
    pathlib.Path(args[args.index("--result-file") + 1]).write_text(json.dumps({"changed": False,
        "retained_divisions": [{"season": 33, "group": 14}], "requests_by_page": {},
        "cache_hits_by_page": {}, "detail_policy": {}}))
elif args[0] == "-":
    os.execv(sys.executable, [sys.executable] + args)
elif args[0] != "refresh_diff.py":
    raise SystemExit("An unchanged refresh tried to build or publish")
''')
            executable.chmod(0o755)
            git = path / "git"
            git.write_text("#!/bin/sh\necho 'Unexpected git operation' >&2\nexit 99\n")
            git.chmod(0o755)
            shutil.copy2(git, path / "npm")
            output = path / "outputs"
            summary = path / "summary"
            env = {**os.environ, "PATH": str(path) + os.pathsep + os.environ["PATH"],
                   "GITHUB_OUTPUT": str(output), "GITHUB_STEP_SUMMARY": str(summary)}
            result = subprocess.run(["bash", str(path / "start.sh"), "--install-dashboard"], env=env, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertRegex(output.read_text(), r"^checked_at=\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} HKT\nchanged=false\n$")
            self.assertIn("skipping build, commit and deployment", result.stdout)
            self.assertIn("### Partial refresh", summary.read_text())
            self.assertIn("season 33, division 14", summary.read_text())

    def test_failed_export_verification_keeps_previous_database(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            shutil.copy2(ROOT / "start.sh", path / "start.sh")
            db = path / "hillen_league.db"
            db.write_bytes(b"Current database")
            executable = path / "python3"
            executable.write_text(f"#!{sys.executable}\n" + '''import json, os, pathlib, sys
args = sys.argv[1:]
if args[0] == "-c":
    os.execv(sys.executable, [sys.executable] + args)
if args[0] == "scraper.py":
    pathlib.Path(args[args.index("--db") + 1]).write_bytes(b"Updated database")
    pathlib.Path(args[args.index("--result-file") + 1]).write_text(json.dumps({"changed": True}))
if args[0] == "server.py":
    assert pathlib.Path(args[args.index("--db") + 1]).read_bytes() == b"Updated database"
''')
            executable.chmod(0o755)
            (path / "scripts").mkdir()
            (path / "scripts/verify_export.sh").write_text("exit 42\n")
            env = {**os.environ, "PATH": str(path) + os.pathsep + os.environ["PATH"]}
            env.pop("GITHUB_STEP_SUMMARY", None)
            env.pop("GITHUB_OUTPUT", None)
            result = subprocess.run(["bash", str(path / "start.sh")], env=env, capture_output=True, text=True)
            self.assertEqual(42, result.returncode, result.stdout + result.stderr)
            self.assertEqual(b"Current database", db.read_bytes())
            self.assertEqual([], list(path.glob(".hillen-refresh-*")))


if __name__ == "__main__":
    unittest.main()
