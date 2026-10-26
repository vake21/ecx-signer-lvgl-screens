#!/usr/bin/env python3
"""Bundle the mockup into ONE self-contained HTML file (scripts and fonts inlined) that
anyone can open by double-clicking: no server, no hosting.

    python3 tools/mockups/mnemonic_nav/bundle.py                 # -> review/mnemonic_nav/mnemonic-nav-mockup.html
    python3 tools/mockups/mnemonic_nav/bundle.py -o some/file.html
    python3 tools/mockups/mnemonic_nav/bundle.py --artifact -o page.html

--artifact writes the variant published as a claude.ai artifact: the platform wraps the
file in its own doctype/head/body skeleton, so those tags are left out, and the page
declares that its side gutters clear a phone's side system bar.
"""

import argparse
import base64
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[2]
DEFAULT_OUT = REPO_ROOT / "review" / "mnemonic_nav" / "mnemonic-nav-mockup.html"


def inline_scripts(html: str) -> str:
    def replace(match):
        source = (HERE / match.group(1)).read_text(encoding="utf-8")
        # A literal "</script" inside the code would end the inline block early.
        return "<script>\n" + source.replace("</script", "<\\/script") + "\n</script>"
    return re.sub(r'<script src="([^"]+)"></script>', replace, html)


def inline_fonts(html: str) -> str:
    def replace(match):
        data = base64.b64encode((HERE / match.group(1)).read_bytes()).decode("ascii")
        return "url(data:font/ttf;base64," + data + ")"
    return re.sub(r"url\((fonts/[^)]+\.ttf)\)", replace, html)


def strip_skeleton(html: str) -> str:
    """Drop the document skeleton (the artifact platform supplies its own) and add the
    side-gutter declaration next to the title."""
    for pattern in (r"<!doctype html>\s*", r'<html lang="en">\s*', r"<head>\s*", r'<meta charset="utf-8">\s*',
                    r'<meta name="viewport"[^>]*>\s*', r"</head>\s*", r"<body>\s*", r"</body>\s*", r"</html>\s*"):
        html, count = re.subn(pattern, "", html, count=1, flags=re.IGNORECASE)
        if not count:
            raise SystemExit(f"bundle.py: expected skeleton tag not found: {pattern}")
    return re.sub(r"(<title>[^<]*</title>)", r'\1\n<meta name="claude:viewport-fit-sides" content="cover">', html, count=1)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-o", "--out", type=Path, default=DEFAULT_OUT, help="output file (default: %(default)s)")
    parser.add_argument("--artifact", action="store_true", help="write the claude.ai artifact variant (no document skeleton)")
    parser.add_argument("--share-url", help="the page's published link; 'Copy link' then hands out this link plus a #share code")
    args = parser.parse_args()

    html = (HERE / "index.html").read_text(encoding="utf-8")
    if args.share_url:
        if not re.fullmatch(r"https://[A-Za-z0-9./_~-]+", args.share_url):
            raise SystemExit("bundle.py: --share-url must be a plain https link")
        html = html.replace('<script src="wordlist.js"></script>',
                            f'<script>window.MOCKUP_SHARE_URL = "{args.share_url}";</script>\n<script src="wordlist.js"></script>', 1)
    bundled = inline_fonts(inline_scripts(html))
    if args.artifact:
        bundled = strip_skeleton(bundled)
    if re.search(r'<script src=|url\(fonts/', bundled):
        raise SystemExit("bundle.py: an external script or font reference was not inlined")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(bundled, encoding="utf-8")
    print(f"wrote {args.out} ({args.out.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
