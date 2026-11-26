import sys
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "plugins" / "soundwave-contribute" / "tools"))
from verify_site import reading_status


class ReaderImageTest(unittest.TestCase):
    def test_closed_zoom_placeholder_and_real_broken_picture(self):
        with sync_playwright() as driver:
            browser = driver.chromium.launch()
            try:
                page = browser.new_page()
                page.set_content("""
                    <img alt="正文配图" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">
                    <dialog><img width="40" height="40" alt="放大图"></dialog>
                """)
                result = reading_status(page)
                self.assertEqual((result["displayedImages"], result["brokenImages"]), (1, 0))
                page.evaluate("document.querySelector('dialog').showModal()")
                result = reading_status(page)
                self.assertEqual((result["displayedImages"], result["brokenImages"]), (2, 1))
            finally:
                browser.close()


if __name__ == "__main__":
    unittest.main()
