from __future__ import annotations

import re
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ARTICLE_DIR = ROOT / "output" / "article_v2"
SOURCE_HTML = ARTICLE_DIR / "ai_builder_article_ebook.html"
PAGES_HTML_DIR = ARTICLE_DIR / "html_pages"
PAGES_PNG_DIR = ARTICLE_DIR / "image_pages_1080x1440"
CHROME = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")


OVERRIDE_CSS = """
html, body {
  width: 1080px;
  height: 1440px;
  margin: 0;
  overflow: hidden;
  background: #fffdf8;
}
.reader {
  width: 1080px;
  height: 1440px;
  min-height: 0;
  padding: 0;
  display: block;
}
.spread {
  width: 1080px;
  max-width: none;
  height: 1440px;
  margin: 0;
  display: block;
}
.book-page {
  width: 1080px;
  height: 1440px;
  min-height: 0;
  aspect-ratio: auto;
  display: block !important;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  overflow: hidden;
}
.book-page + .book-page {
  display: none !important;
}
.page-inner {
  height: 100%;
  padding: 72px 78px;
  overflow: hidden;
}
.cover-page .page-inner {
  padding: 0;
}
.cover-art {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.kicker {
  font-size: 18px;
  margin: 0 0 18px;
}
h1 {
  font-size: 52px;
  line-height: 1.18;
  margin: 0 0 24px;
}
h2 {
  font-size: 42px;
  line-height: 1.28;
  margin: 0 0 28px;
}
.subtitle {
  font-size: 25px;
  line-height: 1.55;
  margin: 0 0 30px;
}
.lead {
  font-size: 25px;
  line-height: 1.72;
}
p {
  font-size: 23px;
  line-height: 1.76;
  margin: 20px 0;
}
blockquote {
  font-size: 26px;
  line-height: 1.62;
  margin: 32px 0;
  padding: 24px 28px;
}
ul {
  margin: 24px 0;
  padding-left: 30px;
}
li {
  font-size: 23px;
  line-height: 1.72;
  margin: 16px 0;
}
.toc {
  margin: 42px 0 0;
  gap: 16px;
}
.toc li {
  font-size: 24px;
  padding: 16px 18px;
}
.toc span {
  width: 62px;
}
.diagram {
  width: 100%;
  margin: 0 0 28px;
}
"""


def extract_style(html: str) -> str:
    match = re.search(r"<style>(.*?)</style>", html, flags=re.S)
    if not match:
        raise RuntimeError("Cannot find <style> block in source HTML.")
    return match.group(1)


def extract_pages(html: str) -> list[str]:
    pages = re.findall(r"(<section class=\"book-page.*?</section>)", html, flags=re.S)
    if not pages:
        raise RuntimeError("Cannot find .book-page sections in source HTML.")
    return pages


def write_standalone_pages(style: str, pages: list[str]) -> list[Path]:
    PAGES_HTML_DIR.mkdir(parents=True, exist_ok=True)
    for old in PAGES_HTML_DIR.glob("page_*.html"):
        old.unlink()
    paths: list[Path] = []
    for index, page in enumerate(pages, start=1):
        page_html = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=1080, initial-scale=1">
  <base href="../">
  <style>
{style}
{OVERRIDE_CSS}
  </style>
</head>
<body>
  <main class="reader">
    <div class="spread">
      {page}
    </div>
  </main>
</body>
</html>
"""
        path = PAGES_HTML_DIR / f"page_{index:02d}.html"
        path.write_text(page_html, encoding="utf-8")
        paths.append(path)
    return paths


def render_pngs(page_paths: list[Path]) -> list[Path]:
    if not CHROME.exists():
        raise RuntimeError(f"Chrome not found: {CHROME}")
    PAGES_PNG_DIR.mkdir(parents=True, exist_ok=True)
    for old in PAGES_PNG_DIR.glob("page_*.png"):
        old.unlink()
    output_paths: list[Path] = []
    for page_path in page_paths:
        png = PAGES_PNG_DIR / f"{page_path.stem}.png"
        subprocess.run(
            [
                str(CHROME),
                "--headless=new",
                "--disable-gpu",
                "--hide-scrollbars",
                "--no-first-run",
                "--no-default-browser-check",
                "--window-size=1080,1440",
                f"--screenshot={png}",
                page_path.resolve().as_uri(),
            ],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        output_paths.append(png)
    return output_paths


def main() -> None:
    html = SOURCE_HTML.read_text(encoding="utf-8")
    style = extract_style(html)
    pages = extract_pages(html)
    page_paths = write_standalone_pages(style, pages)
    output_paths = render_pngs(page_paths)
    print("Exported PNG pages:")
    for path in output_paths:
        print(path)


if __name__ == "__main__":
    main()
