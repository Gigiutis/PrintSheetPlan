"""Build the standalone file and a byte-reproducible source bundle with Python 3.9+."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZipInfo
import argparse

ROOT = Path(__file__).resolve().parent
VERSION = "1.0.0"
SOURCES = {
    "<!-- @license -->": "LICENSE",
    "/* @styles */": "src/style.css",
    "/* @model */": "src/model.js",
    "/* @texts */": "src/texts.js",
    "/* @ui */": "src/ui.js",
}
TEMPLATE = "src/index.html"
EXTRAS = ["build.py", "README.md", "tests/model.test.js", "tests/browser.py",
          ".github/workflows/check.yml", ".gitattributes", ".gitignore"]


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def build(folder, html_only=False):
    folder.mkdir(parents=True, exist_ok=True)
    html = read(TEMPLATE)
    for marker, name in SOURCES.items():
        assert html.count(marker) == 1, marker
        part = read(name)
        if name == "LICENSE":
            part = "<!--\n" + part + "-->"
        html = html.replace(marker, part)
    app = folder / "PrintSheetPlan.html"
    app.write_bytes(html.encode("utf-8"))
    if html_only:
        return
    source = folder / f"PrintSheetPlan-{VERSION}-source.zip"
    # Store uncompressed with normalized LF and fixed metadata, independent of zlib.
    with ZipFile(source, "w") as bundle:
        for name in sorted([TEMPLATE, *SOURCES.values(), *EXTRAS]):
            entry = ZipInfo(f"PrintSheetPlan-{VERSION}/{name}", (2026, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            bundle.writestr(entry, read(name).encode("utf-8"))
    manifest = "".join(f"{sha256(path.read_bytes()).hexdigest()}  {path.name}\n"
                       for path in [app, source])
    (folder / "PrintSheetPlan-SHA256SUMS.txt").write_bytes(manifest.encode("ascii"))
    print(manifest, end="")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    parser.add_argument("--html-only", action="store_true")
    args = parser.parse_args()
    build(args.out, args.html_only)
