#!/usr/bin/env python3
"""Preview acceptance gate for the first-party ISTV and COM Brasil alternatives; no media retained."""
import importlib.util
import json
from pathlib import Path
from time import sleep
spec = importlib.util.spec_from_file_location("playback", Path(__file__).with_name("audit-live-playback.py"))
playback = importlib.util.module_from_spec(spec)
spec.loader.exec_module(playback)
# Published in the broadcasters' own public HTML video source elements.
candidates = {
    "istv.br": "https://video10.logicahost.com.br/redeistv/redeistv/playlist.m3u8",
    "combrasil.br": "https://br5093.streamingdevideo.com.br/abc/abc/playlist.m3u8",
}
results = []
for n in range(2):
    for key, url in candidates.items():
        results.append(playback.test(key, {url}))
    if n == 0:
        sleep(5)
Path("free-tv-source-validation.json").write_text(json.dumps(results, indent=2) + "\n")
print(json.dumps(results, indent=2))
if not all(row["status"] == "decoded" for row in results):
    raise SystemExit("Preview source did not pass both audio/video checks; do not publish.")
