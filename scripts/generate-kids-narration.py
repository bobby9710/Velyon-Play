"""Offline, development-only synthesis of original game narration.

Voice: pt_BR-cadu-medium; https://huggingface.co/rhasspy/piper-voices/tree/main/pt/pt_BR/cadu/medium
Model card documents CC0 training data and CC0 rdh base. Piper itself is
a build-time tool only; model and engine are not shipped with Velyon.
"""
import base64
import json
import pathlib
import subprocess
import sys
import tempfile
import wave
from piper import PiperVoice

root = pathlib.Path(__file__).resolve().parents[1]
phrases = json.loads(subprocess.check_output(["node", "--experimental-strip-types", "scripts/kids-narration-text.mjs"], cwd=root))
voice = PiperVoice.load(sys.argv[1])
target = root / "public/assets"
target.mkdir(parents=True, exist_ok=True)
for file in target.glob("kids-voice-*.json"):
    file.unlink()
manifest = {}
with tempfile.TemporaryDirectory() as temp:
    wav = pathlib.Path(temp) / "voice.wav"
    for i, text in enumerate(phrases):
        with wave.open(str(wav), "wb") as out:
            voice.synthesize_wav(text, out)
        # Bright, playful synthetic character voice (not a recorded child).
        encoded = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(wav), "-af", "asetrate=26460,aresample=22050,atempo=0.90", "-ac", "1", "-b:a", "40k", "-f", "mp3", "-"])
        name = str(i//20)
        manifest[text] = name
        destination = target / ("kids-voice-"+name+".json")
        clips = json.loads(destination.read_text()) if destination.exists() else {}
        clips[text] = base64.b64encode(encoded).decode("ascii")
        destination.write_text(json.dumps(clips, ensure_ascii=False), encoding="utf-8")
(target/"kids-voice-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
print(f"Generated {len(phrases)} phrases in {target}")
