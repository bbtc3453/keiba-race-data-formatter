"""Build a runtime-only Chrome Web Store archive from the working tree."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "manifest.json").read_text())
files = {"manifest.json", "popup.html", "styles.css", "popup.js", "exports.js", "guide.html",
         manifest["background"]["service_worker"], *manifest["icons"].values()}
for entry in manifest["content_scripts"]:
    files.update(entry["js"])
for locale in ("ja", "en"):
    files.add(f"_locales/{locale}/messages.json")
target = root / f"keiba-race-data-formatter-v{manifest['version']}.zip"
with ZipFile(target, "w", ZIP_DEFLATED) as archive:
    for name in sorted(files):
        archive.write(root / name, name)
print(target)
