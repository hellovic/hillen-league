import gzip
from email.message import Message
from pathlib import Path
import ssl
import tempfile
import unittest
from unittest.mock import Mock, patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import scraper

PAGE = '<html><div id="main-content">Source page</div></html>'


def headers(**items):
    result = Message()
    for key, value in items.items():
        result[key.replace("_", "-")] = value
    return result


class FetcherTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        with patch.object(scraper.Fetcher, "_ssl_context", return_value=None):
            self.fetcher = scraper.Fetcher(self.directory.name, refresh=True, delay=0)
        self.addCleanup(self.fetcher.close)

    def test_gzip_and_validator_revalidation(self):
        url = scraper.BASE + "division.php?season_id=33"
        self.fetcher._request = Mock(return_value=(200, headers(Content_Encoding="gzip", ETag='"source-v1"'), gzip.compress(PAGE.encode())))
        self.assertEqual(PAGE, self.fetcher.get(url))
        self.assertEqual("gzip", self.fetcher._request.call_args.args[1]["Accept-Encoding"])
        self.fetcher.responses.clear()
        self.fetcher._request.return_value = (304, headers(), b"")
        self.assertEqual(PAGE, self.fetcher.get(url))
        self.assertEqual('"source-v1"', self.fetcher._request.call_args.args[1]["If-None-Match"])
        self.assertEqual(1, self.fetcher.revalidations)

    def test_missing_intermediate_keeps_tls_verification_enabled(self):
        with patch.object(scraper.urllib.request, "urlopen", side_effect=OSError("offline")):
            ctx = self.fetcher._ssl_context()
        self.assertTrue(ctx.check_hostname)
        self.assertEqual(ssl.CERT_REQUIRED, ctx.verify_mode)

    def test_forced_refetch_bypasses_memory_and_http_validators(self):
        url = scraper.BASE + "scores.php?event_id=1"
        self.fetcher._request = Mock(return_value=(200, headers(ETag='"cached"'), PAGE.encode()))
        self.fetcher.get(url)
        replacement = PAGE.replace("Source page", "Rechecked page")
        self.fetcher._request.return_value = (200, headers(), replacement.encode())
        self.assertEqual(replacement, self.fetcher.get(url, force=True))
        self.assertNotIn("If-None-Match", self.fetcher._request.call_args.args[1])
        self.assertEqual(replacement, self.fetcher.get(url))

    def test_invalid_response_is_not_retried_or_cached(self):
        self.fetcher._request = Mock(return_value=(200, headers(), b"<html>Unavailable</html>"))
        with self.assertRaises(scraper.ScrapeError):
            self.fetcher.get(scraper.BASE + "division.php")
        self.assertEqual(1, self.fetcher._request.call_count)
        self.assertFalse(self.fetcher.responses)

    def test_missing_detail_page_flows_through_division_fallback(self):
        url = scraper.BASE + "scores.php?event_id=1"
        self.fetcher._request = Mock(return_value=(404, headers(), b""))
        with self.assertRaises(scraper.DivisionPageError) as caught:
            scraper.division_page(self.fetcher, url)
        self.assertEqual(url, caught.exception.url)
        self.assertEqual(1, self.fetcher._request.call_count)

    def test_rate_limit_respects_retry_after(self):
        self.fetcher._request = Mock(side_effect=[(429, headers(Retry_After="7"), b""), (200, headers(), PAGE.encode())])
        with patch.object(scraper.time, "sleep") as sleep:
            self.fetcher.get(scraper.BASE + "division.php")
        sleep.assert_any_call(7.0)
        self.assertEqual(1, self.fetcher.retries)

    def test_long_retry_after_aborts_without_hammering(self):
        self.fetcher._request = Mock(return_value=(503, headers(Retry_After="3600"), b""))
        with self.assertRaises(scraper.ScrapeError):
            self.fetcher.get(scraper.BASE + "division.php")
        self.assertEqual(1, self.fetcher._request.call_count)

    def test_two_urls_reuse_one_https_connection(self):
        response = Mock(status=200, headers=headers(), will_close=False)
        response.read.return_value = PAGE.encode()
        connection = Mock(sock=None)
        def request(*args, **kwargs):
            connection.sock = object()
        connection.request.side_effect = request
        connection.getresponse.return_value = response
        with patch.object(scraper.http.client, "HTTPSConnection", return_value=connection) as factory:
            self.fetcher.get(scraper.BASE + "division.php?season_id=32")
            self.fetcher.get(scraper.BASE + "division.php?season_id=33")
        factory.assert_called_once()
        self.assertEqual(2, self.fetcher.requests)
        self.assertEqual(1, self.fetcher.handshakes)
        self.assertEqual({"division.php": 2}, self.fetcher.metrics()["requests_by_page"])

    def test_eviction_reuses_fetched_html_without_another_source_request(self):
        self.fetcher._request = Mock(return_value=(200, headers(), PAGE.encode()))
        urls = [scraper.BASE + f"division.php?season_id={i}" for i in range(33)]
        for url in urls:
            self.fetcher.get(url)
        self.assertEqual(32, len(self.fetcher.responses))
        self.assertEqual(33, self.fetcher.metrics()["unique_pages"])
        self.assertNotIn(urls[0], self.fetcher.responses)
        self.assertEqual(PAGE, self.fetcher.get(urls[0], max_age=0))
        self.assertEqual(33, self.fetcher._request.call_count)

    def test_expired_cache_is_checked_but_fresh_cache_is_reused(self):
        url = scraper.BASE + "division.php"
        Path(self.fetcher._cache_path(url)).write_text(PAGE)
        self.fetcher._request = Mock(return_value=(200, headers(), PAGE.encode()))
        self.assertEqual(PAGE, self.fetcher.get(url, max_age=3600))
        self.fetcher._request.assert_not_called()
        self.fetcher.responses.clear()
        self.fetcher.get(url, max_age=0)
        self.fetcher._request.assert_called_once()


if __name__ == "__main__":
    unittest.main()
