"""Open the public archive as a signed-out reader. Requires Playwright and Chromium."""
import argparse
import json
import sys
import time
from urllib.request import urlopen
from urllib.parse import urlsplit, urlunsplit
from playwright.sync_api import sync_playwright

SITE = "https://collab.skillflow.run"
PROJECT = "117872416168846336"
HOME = f"{SITE}/projects/{PROJECT}?tab=home"
LABELS = {"transcript_html": "完整逐字稿", "illustrated_summary_html": "深度图文"}


def archive_frame(page):
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        for frame in page.frames:
            if frame.locator(".site-brand__zh").count() and frame.locator("#app").inner_text().strip():
                return frame
        page.wait_for_timeout(500)
    raise RuntimeError("公开活动主页在 90 秒内未加载出节目目录。")


def reading_status(reader):
    broken = 0
    displayed = 0
    for picture in reader.locator("img").all():
        # A closed zoom dialog has an empty image slot until the reader clicks a figure.
        if not picture.evaluate("img => img.getClientRects().length > 0 && getComputedStyle(img).visibility === 'visible'"):
            continue
        displayed += 1
        picture.evaluate("img => img.scrollIntoView({block:'center'})")
        loaded = picture.evaluate("""async img => {
            try { await img.decode(); } catch { return false; }
            return img.complete && img.naturalWidth > 0;
        }""")
        if not loaded:
            broken += 1
    reading = reader.evaluate("""() => ({title:document.title,
        characters:document.body.innerText.trim().length,
        overflow:document.documentElement.scrollWidth > innerWidth+2})""")
    return {**reading, "displayedImages": displayed, "brokenImages": broken}


def checked_view(browser, width, height, work, labels, search_terms):
    context = browser.new_context(viewport={"width": width, "height": height})
    try:
        page = context.new_page()
        page.set_default_timeout(35000)
        page.goto(HOME, wait_until="domcontentloaded")
        frame = archive_frame(page)
        author = work["creatorName"]
        # On narrow screens the navigation is behind the menu button.
        nav = frame.locator('#site-nav a[href="#/latest"]')
        if not nav.is_visible():
            frame.locator("#mobile-menu").click()
        nav.click()
        box = frame.locator("#list-search")
        # Use CSS.escape on the value rather than interpolating untrusted source text.
        escaped = frame.evaluate("key => CSS.escape(key)", work["metadata"]["canonical_episode_id"])
        toggle = frame.locator("button[data-expand=" + escaped + "]")
        for term in search_terms:
            if not term:
                continue
            box.fill(term)
            frame.locator("#list-search-run").click()
            try:
                toggle.first.wait_for(state="visible", timeout=7000)
                break
            except Exception:
                continue
        count = toggle.count()
        if count != 1:
            raise RuntimeError(f"{width}px 节目列表中匹配到 {count} 行，待核验。")
        toggle.click()
        row = toggle.locator("xpath=ancestor::article[1]")
        credits = row.locator(".episode-transcript-note").all_text_contents()
        if any("逐字稿：" in note and "深度图文：" in note for note in credits):
            if not any(author in note for note in credits):
                raise RuntimeError("同一期两位参与者的展开署名没有匹配当前投稿人。")
        opened = []
        for label in labels:
            link = row.get_by_role("link", name=label, exact=False)
            if link.count() != 1:
                raise RuntimeError(f"{width}px 找不到唯一的「{label}」入口。")
            with page.expect_popup() as popup:
                link.click()
            reader = popup.value
            reader.wait_for_load_state("domcontentloaded")
            reader.locator("body").wait_for()
            reader.wait_for_function("document.body.innerText.trim().length > 240")
            reading = reading_status(reader)
            if not reading["title"] or reading["overflow"] or reading["brokenImages"]:
                raise RuntimeError(f"{width}px 的「{label}」阅读页未通过检查：{reading}")
            # Storage signs public downloads for a short time. The proof only needs the asset path.
            parts = urlsplit(reader.url)
            asset_path = urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))
            opened.append({"label": label, "url": asset_path, **reading})
            reader.close()
        # Verify that this contributor is visibly credited on the public site as well.
        home_link = frame.locator(".site-brand")
        home_link.click()
        frame.get_by_text(author, exact=True).first.wait_for(state="visible")
        return {"width": "desktop" if width > 700 else "mobile", "rows": count, "opened": opened, "rowCredits": credits}
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description="核对未登录访客的声波档案阅读体验")
    parser.add_argument("--submission", required=True)
    parser.add_argument("--search", action="append", default=[])
    parser.add_argument("--channel", help="使用本机 chrome 或 msedge；默认使用 Playwright Chromium")
    args = parser.parse_args()
    if not args.submission.isdecimal():
        raise ValueError("请输入平台返回的数字作品号。")
    with urlopen(f"{SITE}/cloud/api/collaboration/projects/{PROJECT}/results/{args.submission}", timeout=30) as response:
        work = json.load(response)
    meta = work["metadata"]
    wanted = [LABELS[o["key"]] for o in work["outputs"] if o["key"] in LABELS]
    if not wanted or not work.get("creatorName"):
        raise ValueError("公开作品详情缺少署名或可读成果。")
    terms = args.search + [meta.get("original_title"), work.get("title")]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True)
        try:
            views = [checked_view(browser, w, h, work, wanted, terms) for w, h in [(1440, 900), (390, 844)]]
        finally:
            browser.close()
    print(json.dumps({"author": work["creatorName"], "episodeId": meta["canonical_episode_id"], "views": views}, ensure_ascii=False))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
