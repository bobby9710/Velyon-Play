#!/usr/bin/env python3
"""Preview acceptance gate for the first-party ISTV alternative; no media retained."""
import importlib.util
import json
from pathlib import Path
from time import sleep
spec = importlib.util.spec_from_file_location("playback", Path(__file__).with_name("audit-live-playback.py"))
playback = importlib.util.module_from_spec(spec)
spec.loader.exec_module(playback)
# Published in the official broadcaster's public HTML video source at https://istv.com.br/aovivo/.
url = "https://video10.logicahost.com.br/redeistv/redeistv/playlist.m3u8"
results = []
for n in range(2):
    results.append(playback.test("istv.br", {url}))
    if n == 0:
        sleep(5)
Path("free-tv-source-validation.json").write_text(json.dumps(results, indent=2) + "\n")
print(json.dumps(results, indent=2))
if not all(row["status"] == "decoded" for row in results):
    raise SystemExit("Preview source did not pass both audio/video checks; do not publish.")
