#!/usr/bin/env python3
"""Velyon Smart Converter 2.0: local preparation of authorized videos.
Requires Python 3.9+, ffmpeg and ffprobe on PATH. No network, credentials or upload.
"""
import argparse
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unicodedata

MAX_OUTPUT = 5 * 1024**3
MAX_INPUT = 10 * 1024**3
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mkv"}
AUX_DIR = re.compile(r"^(samples?|amostras?|extras?|bonus|trailers?|teasers?|tutorials?|tutoriais|promos?|featurettes?|behind the scenes|bastidores)$")
AUX_HEAD = re.compile(r"^(tutorial|sample|amostra|trailer|teaser|promo|featurette|bastidores|behind the scenes|leia me|readme)( |$)")
AUX_TAIL = re.compile(r" (sample|amostra|trailer|teaser|featurette|behind the scenes|bastidores)$")

def normal(value):
    return re.sub(r"[^\w]+", " ", "".join(c for c in unicodedata.normalize("NFD", value.lower()) if not unicodedata.combining(c)).replace("_", " ")).strip()

def auxiliary(relative):
    name = normal(relative.stem)
    return any(AUX_DIR.fullmatch(normal(p)) for p in relative.parts[:-1]) or bool(AUX_HEAD.search(name) or AUX_TAIL.search(name))

def probe(path):
    proc = subprocess.run(["ffprobe", "-v", "error", "-protocol_whitelist", "file,pipe", "-show_streams", "-show_format", "-of", "json", str(path)], check=True, capture_output=True, text=True, timeout=60)
    p = json.loads(proc.stdout)
    dur = float(p["format"]["duration"])
    if not math.isfinite(dur) or dur <= 0:
        raise ValueError("Duração inválida.")
    return p

def streams(p, kind):
    return [s for s in p["streams"] if s["codec_type"] == kind and not (kind == "video" and s.get("disposition", {}).get("attached_pic"))]

def compatible(v):
    return v.get("codec_name") == "h264" and v.get("pix_fmt") == "yuv420p" and 0 < v.get("level", 0) <= 42 and max(v.get("width", 0), v.get("height", 0)) <= 1920 and 0 < min(v.get("width", 0), v.get("height", 0)) <= 1080

def aac(s):
    return s.get("codec_name") == "aac" and s.get("profile") == "LC" and 0 < s.get("channels", 0) <= 6

def prepare_args(before, source, output):
    if "matroska" not in before["format"]["format_name"].split(",") or len(streams(before, "video")) != 1:
        raise ValueError("MKV inválido ou com múltiplos vídeos.")
    v = streams(before, "video")[0]
    audio, subtitles = streams(before, "audio"), streams(before, "subtitle")
    if any(s.get("codec_name") not in {"subrip", "ass", "ssa", "webvtt", "mov_text", "text"} for s in subtitles):
        raise ValueError("Legenda gráfica ou incompatível; não será descartada silenciosamente.")
    if any(not 0 < s.get("channels", 0) <= 6 for s in audio):
        raise ValueError("Áudio com mais de seis canais ou canais desconhecidos.")
    args = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-xerror", "-protocol_whitelist", "file,pipe", "-i", str(source)]
    for s in [v, *audio, *subtitles]:
        args += ["-map", "0:" + str(s["index"])]
    args += ["-map_metadata", "0"]
    args += ["-c:v", "copy"] if compatible(v) else ["-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-vf", "scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2"]
    for i, a in enumerate(audio):
        suffix = ":a:" + str(i)
        if aac(a):
            args += ["-c" + suffix, "copy"]
        else:
            args += ["-c" + suffix, "aac", "-profile" + suffix, "aac_low", "-ac" + suffix, str(a["channels"]), "-b" + suffix, "384k" if a["channels"] > 2 else "160k"]
    if subtitles:
        args += ["-c:s", "mov_text"]
    return args + ["-movflags", "+faststart", "-fs", str(MAX_OUTPUT), "-progress", "pipe:1", "-y", str(output)]

def validate(before, after):
    d = float(before["format"]["duration"])
    if "mp4" not in after["format"]["format_name"].split(",") or len(streams(after, "video")) != 1 or not compatible(streams(after, "video")[0]) or abs(d-float(after["format"]["duration"])) > min(2, max(.5, d*.002)):
        raise ValueError("Vídeo ou duração não preservados.")
    for kind in ("audio", "subtitle"):
        old, new = streams(before, kind), streams(after, kind)
        if len(old) != len(new):
            raise ValueError("Faixas não preservadas.")
        for a, b in zip(old, new):
            lang = a.get("tags", {}).get("language")
            if (kind == "audio" and (not aac(b) or a["channels"] != b["channels"])) or (kind == "subtitle" and b.get("codec_name") != "mov_text") or (lang and lang != "und" and lang != b.get("tags", {}).get("language")):
                raise ValueError("Codec, canais ou idiomas não preservados.")

def convert(source, target, log):
    if target.exists() or target.is_symlink():
        raise ValueError("Destino já existe; nada sobrescrito.")
    if source.stat().st_size <= 0 or source.stat().st_size > MAX_INPUT:
        raise ValueError("Arquivo vazio ou maior que 10 GiB.")
    target.parent.mkdir(parents=True, exist_ok=True)
    # Never follow a destination directory symlink.
    if target.parent.resolve() != target.parent.absolute():
        raise ValueError("Destino com link simbólico.")
    before = probe(source)
    if len(streams(before, "video")) != 1:
        raise ValueError("Não contém um vídeo principal único.")
    with tempfile.TemporaryDirectory(prefix=".velyon-", dir=target.parent) as temp:
        partial = Path(temp) / ("prepared" + target.suffix)
        if source.suffix.lower() == ".mkv":
            with tempfile.TemporaryFile(mode="w+t", encoding="utf-8") as errors:
                with subprocess.Popen(prepare_args(before, source, partial), stdout=subprocess.PIPE, stderr=errors, text=True) as proc:
                    for line in proc.stdout:
                        if line.startswith("out_time_us="):
                            try:
                                percent = min(99, int(int(line.split("=", 1)[1]) / 10000 / float(before["format"]["duration"])))
                                log(f"  Conversão: {percent}%")
                            except ValueError:
                                pass
                    if proc.wait() != 0:
                        errors.seek(0)
                        raise ValueError("FFmpeg falhou: " + errors.read(1500))
            validate(before, probe(partial))
        else:
            valid_format = "mp4" if source.suffix.lower() == ".mp4" else "webm"
            if valid_format not in before["format"]["format_name"].split(","):
                raise ValueError("Extensão não corresponde ao formato real.")
            if source.stat().st_size > MAX_OUTPUT:
                raise ValueError("MP4/WebM maior que 5 GiB.")
            shutil.copyfile(source, partial)
        if not 0 < partial.stat().st_size <= MAX_OUTPUT:
            raise ValueError("Saída excede 5 GiB; nenhum arquivo disponibilizado.")
        # Atomic no-overwrite where hard links are supported; otherwise fail closed.
        os.link(partial, target)
    log("  Pronto: " + str(target))

def batch(source, target, log=print):
    source, target = Path(source).resolve(), Path(target).resolve()
    if not source.exists() or source == target or (source.is_dir() and source in target.parents):
        raise ValueError("Escolha uma pasta de saída diferente, fora da origem.")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise ValueError("Instale FFmpeg e FFprobe e coloque ambos no PATH.")
    files = [source] if source.is_file() else sorted(source.rglob("*"))
    succeeded = failed = ignored = 0
    target.mkdir(parents=True, exist_ok=True)
    for f in files:
        if f.is_symlink() or not f.is_file():
            continue
        rel = Path(f.name) if source.is_file() else f.relative_to(source)
        if f.suffix.lower() not in VIDEO_EXTENSIONS or (source.is_dir() and auxiliary(rel)):
            ignored += 1
            log("Ignorado (auxiliar/formato): " + str(rel))
            continue
        if len(f.name) > 234:
            failed += 1
            log("Rejeitado (nome longo): " + str(rel))
            continue
        out = (target / rel).with_suffix(".mp4" if f.suffix.lower() == ".mkv" else f.suffix.lower())
        try:
            if not out.resolve().is_relative_to(target):
                raise ValueError("Destino fora da pasta de saída.")
            log("Preparando: " + str(rel))
            convert(f, out, log)
            succeeded += 1
        except (OSError, ValueError, KeyError, subprocess.SubprocessError) as e:
            failed += 1
            log("Falha: " + str(rel) + " — " + str(e))
    log(f"Concluído: {succeeded} preparados | {ignored} ignorados | {failed} falhas.")
    return succeeded, ignored, failed

def gui():
    import tkinter as tk
    from tkinter import filedialog, messagebox
    import queue
    import threading
    root = tk.Tk()
    root.title("Velyon Smart Converter 2.0")
    root.geometry("720x460")
    messages = queue.Queue()
    text = tk.Text(root, wrap="word")
    text.pack(fill="both", expand=True, padx=12, pady=12)
    text.insert("end", "Selecione apenas vídeos que você tem autorização para distribuir. Os originais não são alterados.\n")
    def start(folder):
        source = filedialog.askdirectory() if folder else filedialog.askopenfilename(filetypes=[("Vídeos", "*.mkv *.mp4 *.webm")])
        if not source:
            return
        target = filedialog.askdirectory(title="Escolha uma pasta de saída")
        if not target:
            return
        for b in buttons:
            b["state"] = "disabled"
        def work():
            try: batch(source, target, messages.put)
            except Exception as e: messages.put("Erro: " + str(e))
            finally: messages.put(None)
        threading.Thread(target=work, daemon=False).start()
    buttons = [tk.Button(root, text="Selecionar pasta", command=lambda:start(True)), tk.Button(root,text="Selecionar vídeo",command=lambda:start(False))]
    for b in buttons: b.pack(side="left", padx=12, pady=12)
    def poll():
        try:
            while True:
                item = messages.get_nowait()
                if item is None:
                    for b in buttons: b["state"] = "normal"
                else:
                    text.insert("end", item+"\n")
                    text.see("end")
        except queue.Empty: pass
        root.after(150, poll)
    root.protocol("WM_DELETE_WINDOW", lambda: root.destroy() if buttons[0]["state"] != "disabled" else messagebox.showinfo("Conversão", "Aguarde o término antes de fechar."))
    poll()
    root.mainloop()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?")
    parser.add_argument("target", nargs="?")
    args = parser.parse_args()
    if args.source and args.target:
        try:
            _, _, failures = batch(args.source, args.target)
        except Exception as e:
            parser.exit(1, str(e)+"\n")
        raise SystemExit(1 if failures else 0)
    if args.source or args.target:
        parser.error("Informe origem e destino.")
    gui()
