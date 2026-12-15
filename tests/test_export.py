import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import server


class ExportTests(unittest.TestCase):
    def test_non_export_directory_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory, "source.txt")
            source.write_text("keep this")
            with self.assertRaises(SystemExit):
                server.export_static(directory)
            self.assertEqual("keep this", source.read_text())

    def test_build_failure_preserves_previous_export(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory, "site")
            site.mkdir()
            (site / ".nojekyll").touch()
            index = site / "index.html"
            index.write_text("previous build")
            with patch.object(server, "build_react_dashboard", side_effect=RuntimeError("build failed")):
                with self.assertRaisesRegex(RuntimeError, "build failed"):
                    server.export_static(site)
            self.assertEqual("previous build", index.read_text())

    def test_split_files_preserve_every_payload_and_version_independently(self):
        bundle = {
            "meta": {"refreshed_at": "2026-11-04 13:51:44"},
            "season/33": {"season_id": 33},
            "33/16/players": [{"player_id": 15202}],
            "33/16/players/15202": {"pts": 28},
            "32/26/players/15202": {"pts": 100},
        }
        with tempfile.TemporaryDirectory() as directory:
            server.write_split_data(directory, bundle)
            text = Path(directory, "league-bootstrap.js").read_text()
            bootstrap = json.loads(text.split("window.LEAGUE_DATA = ")[1].rstrip(";\n"))
            self.assertNotIn("33/16/players/15202", bootstrap)
            manifest = bootstrap["__detail_files"]
            for key, url in manifest.items():
                payload = json.loads(Path(directory, url.split("?")[0]).read_text())
                self.assertEqual(bundle[key], payload[key])
            marker = Path(directory, "data/version.json")
            version = json.loads(marker.read_text())["version"]
            self.assertIn(version, Path(directory, "league-bootstrap-lite.js").read_text())
            previous = manifest.copy()
            bundle["33/16/players/15202"]["pts"] = 29
            server.write_split_data(directory, bundle)
            text = Path(directory, "league-bootstrap.js").read_text()
            updated = json.loads(text.split("window.LEAGUE_DATA = ")[1].rstrip(";\n"))["__detail_files"]
            self.assertNotEqual(version, json.loads(marker.read_text())["version"])
            self.assertNotEqual(previous["33/16/players/15202"], updated["33/16/players/15202"])
            self.assertEqual(previous["32/26/players/15202"], updated["32/26/players/15202"])

    def test_export_story_previews_and_asset_versions(self):
        def fake_build(directory):
            path = Path(directory)
            (path / "assets").mkdir()
            (path / "assets/index.js").write_text("app")
            (path / "assets/index.css").write_text("styles")
            (path / "index.html").write_text('<script src="./assets/index.js"></script><link href="./assets/index.css"><script src="/league-bootstrap.js"></script>')
        with tempfile.TemporaryDirectory() as directory, patch.object(server, "build_react_dashboard", fake_build):
            # Use a separate database copy so no test can touch the source DB.
            import sqlite3
            from contextlib import closing
            db = str(Path(directory) / "league.db")
            with closing(sqlite3.connect(ROOT / "hillen_league.db")) as src, closing(sqlite3.connect(db)) as dst:
                src.backup(dst)
            output = str(Path(directory) / "site")
            server.export_static(output, db)
            before = Path(output, "index.html").read_text()
            story_title = '<meta property="og:title" content="鍾睿心 — Player Story">'
            for player_id in (15380, 15423):
                page = Path(output, "player-story", str(player_id), "index.html").read_text(encoding="utf-8")
                self.assertIn(story_title, page)
                self.assertIn(f'content="{server.SITE_URL}player-story/{player_id}/"', page)
                self.assertIn('location.replace("../../#/player-story/15380")', page)
            directory_page = Path(output, "player-story", "index.html").read_text(encoding="utf-8")
            self.assertIn('<meta property="og:title" content="Player Stories — Hillen League">', directory_page)
            self.assertIn('location.replace("../#/player-story" + location.search)', directory_page)
            with closing(sqlite3.connect(db)) as c:
                c.execute("UPDATE refresh_meta SET value='2026-11-05 08:05:00'")
                c.commit()
            server.export_static(output, db)
            after = Path(output, "index.html").read_text()
            import re
            assets = lambda text: re.findall(r'assets/[^"<>]+', text)
            self.assertEqual(assets(before), assets(after))
            self.assertNotEqual(before, after)


if __name__ == "__main__":
    unittest.main()
