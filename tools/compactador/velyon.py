"""Velyon Compactador • Python 3.9+"""
import csv
import hashlib
import json
from pathlib import Path
import queue
import re
import shutil
import subprocess
import tempfile
import threading
import tkinter as tk
from tkinter import filedialog, messagebox, ttk

HERE = Path(__file__).resolve().parent
events = queue.Queue()
stop = threading.Event()


def binary(name):
    path = shutil.which(name, path=str(HERE)) or shutil.which(name)
    if not path:
        raise RuntimeError(f"Instale {name} ou coloque o executável junto do programa.")
    return path


def run(tool, *args):
    if stop.is_set():
        raise InterruptedError()
    cmd = [binary(tool), *map(str, args)]
    with tempfile.TemporaryFile() as errors, subprocess.Popen(
        cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=errors,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)
    ) as proc:
        while True:
            try:
                data = proc.communicate(timeout=0.3)[0]
                break
            except subprocess.TimeoutExpired:
                if stop.is_set():
                    proc.kill()
                    proc.communicate()
                    raise InterruptedError()
        errors.seek(0)
        err = errors.read().decode("utf8", "replace").strip()
        if proc.returncode or (tool != "rclone" and err):
            raise RuntimeError(err[-380:] or f"Falha em {tool}")
        return data.decode("utf8", "replace")


def signature(path):
    meta = json.loads(run("ffprobe", "-v", "error", "-show_streams", "-show_chapters",
                          "-show_data_hash", "sha256", "-of", "json", path))
    fields = ("codec_name codec_type profile width height pix_fmt color_space color_range "
              "color_transfer color_primaries sample_rate channels channel_layout "
              "sample_aspect_ratio extradata_hash disposition side_data_list").split()
    streams = []
    for track in meta["streams"]:
        tags = track.get("tags", {})
        streams.append(([track.get(k) for k in fields], tags.get("language", "und"),
                        tags.get("title", "")))
    if not any(t["codec_type"] == "video" and not t["disposition"].get("attached_pic")
               for t in meta["streams"]):
        raise ValueError("Sem faixa de vídeo")
    chapters = [(c["start_time"], c["end_time"], c.get("tags")) for c in meta["chapters"]]
    # Hash compressed packet data, timestamps and flags separately for each track.
    digests = [hashlib.sha256() for _ in streams]
    command = [binary("ffprobe"), "-v", "error", "-show_packets", "-show_entries",
               "packet=stream_index,pts_time,dts_time,duration_time,flags,size,data_hash",
               "-show_data_hash", "sha256", "-of", "compact=p=0:nk=0", str(path)]
    packets = hashes = 0
    with tempfile.TemporaryFile() as errors, subprocess.Popen(
        command, stdout=subprocess.PIPE, stderr=errors, stdin=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)
    ) as proc:
        try:
            current = None
            for line in proc.stdout:
                if stop.is_set():
                    raise InterruptedError()
                if line.startswith(b"stream_index="):
                    current = digests[int(line.split(b"|", 1)[0].split(b"=")[1])]
                    packets += 1
                if current is None:
                    raise ValueError("Pacote não identificado")
                hashes += line.count(b"data_hash=SHA256:")
                current.update(line)
            if proc.wait() or errors.tell() or not packets or hashes != packets:
                raise ValueError("Verificação dos pacotes inconclusiva")
        finally:
            if proc.poll() is None:
                proc.kill()
    return streams, chapters, [d.digest() for d in digests]


def optimize(src, dest):
    original = src.stat()
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        output = Path(tmp) / dest.name
        flags = ["-movflags", "+faststart"] if dest.suffix.lower() == ".mp4" else []
        run("ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", src, "-map", "0",
            "-map_metadata", "0", "-map_chapters", "0", "-c", "copy", *flags, output)
        size = output.stat().st_size
        if not 0 < size < original.st_size:
            return "Original • sem redução"
        if signature(src) != signature(output):
            return "Original • diferenças detectadas"
        if src.stat().st_mtime_ns != original.st_mtime_ns:
            raise ValueError("Arquivo alterado durante a leitura")
        output.rename(dest)
        return "Otimizado e verificado"


def process(folder, destination, remote, folder_id):
    try:
        binary("ffmpeg")
        binary("ffprobe")
        if remote:
            remotes = run("rclone", "listremotes", "--long").splitlines()
            if not any(x.split() == [remote + ":", "drive"] for x in remotes):
                raise ValueError("Conexão Google Drive não encontrada. Confira o nome no rclone.")
        files = sorted(p for p in folder.rglob("*") if not p.is_symlink() and p.is_file()
                       and p.suffix.lower() in (".mp4", ".webm") and folder in p.resolve().parents)
        if not files:
            raise ValueError("Nenhum MP4 ou WebM encontrado.")
        batch = Path(tempfile.mkdtemp(prefix="Velyon-", dir=destination))
        out = batch / "Videos"
        out.mkdir()
        events.put(("log", f"Destino: {batch}"))
        saved = failures = sent = 0
        with (batch / "Relatorio.csv").open("w", encoding="utf-8-sig", newline="") as report:
            writer = csv.writer(report, delimiter=";")
            writer.writerow(["Arquivo", "Original (bytes)", "Final (bytes)", "Resultado", "Drive"])
            for n, src in enumerate(files, 1):
                if stop.is_set():
                    raise InterruptedError()
                rel = src.relative_to(folder)
                dest = out / rel
                events.put(("status", f"{n}/{len(files)}   {src.name}"))
                size = final = 0
                upload = "—"
                try:
                    size = src.stat().st_size
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    try:
                        result = optimize(src, dest)
                    except (RuntimeError, ValueError, OSError, KeyError, IndexError) as exc:
                        if stop.is_set():
                            raise InterruptedError()
                        result = "Original • " + str(exc)
                    if not dest.exists():
                        with dest.open("xb") as target, src.open("rb") as source:
                            while chunk := source.read(4 * 1024 * 1024):
                                if stop.is_set():
                                    raise InterruptedError()
                                target.write(chunk)
                        shutil.copystat(src, dest)
                    final = dest.stat().st_size
                    saved += size - final
                except (OSError, RuntimeError) as exc:
                    dest.unlink(missing_ok=True)
                    if stop.is_set():
                        raise InterruptedError()
                    failures += 1
                    result = "Falha local • " + str(exc)
                else:
                    if remote:
                        events.put(("status", f"Enviando {n}/{len(files)}   {src.name}"))
                        try:
                            run("rclone", "copyto", dest, remote + ":" + rel.as_posix(),
                                "--drive-root-folder-id", folder_id, "--immutable", "--checksum",
                                "--retries", "2", "--log-level", "ERROR")
                            sent += 1
                            upload = "Enviado ou idêntico"
                        except (OSError, RuntimeError) as exc:
                            if stop.is_set():
                                raise InterruptedError()
                            failures += 1
                            upload = "Falha no envio • " + str(exc)
                writer.writerow(["./" + rel.as_posix(), size, final, result, upload])
                report.flush()
                events.put(("log", f"{rel}   •   {result}   {upload}"))
                events.put(("progress", (n * 100 / len(files), saved, sent, failures)))
        events.put(("done", f"Concluído • {len(files)} vídeos • {failures} falha(s)"))
    except InterruptedError:
        events.put(("done", "Cancelado • os arquivos já concluídos foram mantidos"))
    except Exception as exc:
        events.put(("done", "Interrompido • " + str(exc)))


def main():
    app = tk.Tk()
    app.title("Velyon Play • Compactador")
    app.geometry("760x655")
    app.minsize(580, 555)
    bg, fg, accent = "#13121e", "#faf8ff", "#c4adff"
    app.configure(bg=bg, padx=24, pady=18)
    app.columnconfigure(0, weight=1)
    app.rowconfigure(10, weight=1)
    style = ttk.Style()
    style.theme_use("clam")
    style.configure(".", background=bg, foreground=fg, font=("Arial", 11))
    style.configure("TEntry", fieldbackground="#252337", padding=7, bordercolor="#504867")
    style.configure("TButton", background="#403553", padding=8, borderwidth=0)
    style.configure("Start.TButton", background=accent, foreground=bg)
    style.map("TButton", background=[("active", "#7056b4")], foreground=[("active", "white")])
    style.map("TCheckbutton", background=[("active", bg)])
    style.configure("Horizontal.TProgressbar", background=accent, troughcolor="#302c43")
    source, target, name, drive = [tk.StringVar() for _ in range(4)]
    name.set("velyon")
    send = tk.BooleanVar()
    state = tk.StringVar(value="Selecione duas pastas diferentes.")
    stats = tk.StringVar(value="Os arquivos originais serão preservados.")
    widgets = []
    busy = False

    def label(row, text, **opts):
        ttk.Label(app, text=text, **opts).grid(row=row, column=0, sticky="ew", pady=4)

    def pick(var):
        path = filedialog.askdirectory(mustexist=True)
        if path:
            var.set(path)

    label(0, "V E L Y O N   /   V Í D E O", foreground=accent, font=("Arial", 10, "bold"))
    label(1, "Compactador sem perdas", font=("Arial", 23, "bold"))
    label(2, "MP4 e WebM   •   Inclui subpastas   •   A redução pode ser zero")
    for i, (title, var) in enumerate([("Origem", source), ("Destino local", target)]):
        frame = ttk.Frame(app)
        frame.grid(row=3+i, column=0, sticky="ew", pady=5)
        ttk.Label(frame, text=title, width=13).pack(side="left")
        entry = ttk.Entry(frame, textvariable=var)
        entry.pack(side="left", expand=True, fill="x")
        button = ttk.Button(frame, text="Escolher", command=lambda v=var: pick(v))
        button.pack(side="left", padx=(8, 0))
        widgets.extend([entry, button])

    cloud = ttk.Frame(app)
    cloud.grid(row=6, column=0, sticky="ew", pady=4)
    fields = []
    for title, var, width in [("Conexão rclone", name, 10), ("Pasta do Drive (link ou ID)", drive, 20)]:
        ttk.Label(cloud, text=title).pack(side="left", padx=(0, 6))
        field = ttk.Entry(cloud, textvariable=var, width=width, state="disabled")
        field.pack(side="left", fill="x", expand=var is drive, padx=(0, 6))
        fields.append(field)

    def toggle():
        for field in fields:
            field.configure(state="normal" if send.get() and not busy else "disabled")

    check = ttk.Checkbutton(app, text="Enviar também ao Google Drive após verificar cada vídeo",
                            variable=send, command=toggle)
    check.grid(row=5, column=0, sticky="w", pady=8)
    widgets.append(check)
    label(7, "", textvariable=state, width=1, wraplength=520)
    bar = ttk.Progressbar(app)
    bar.grid(row=8, column=0, sticky="ew", pady=6)
    label(9, "", textvariable=stats, foreground=accent)
    log = tk.Text(app, bg="#201e30", fg=fg, wrap="word", height=5, width=1,
                  state="disabled", borderwidth=0, padx=10, pady=8)
    log.grid(row=10, column=0, sticky="nsew", pady=6)

    def lock(value):
        nonlocal busy
        busy = value
        for widget in widgets:
            widget.configure(state="disabled" if value else "normal")
        cancel.configure(state="normal" if value else "disabled")
        toggle()

    def start():
        src, dst = Path(source.get()).resolve(), Path(target.get()).resolve()
        if not source.get() or not target.get() or not src.is_dir() or not dst.is_dir():
            return messagebox.showerror("Pastas", "Escolha duas pastas existentes.")
        if src == dst or src in dst.parents:
            return messagebox.showerror("Destino", "Escolha um destino fora da pasta de origem.")
        remote = folder = ""
        if send.get():
            remote = name.get().strip().rstrip(":")
            match = re.fullmatch(r"(?:https://drive\.google\.com/drive/(?:u/\d+/)?folders/)?"
                                 r"([a-zA-Z0-9_-]+)\/?(?:\?.*)?", drive.get().strip())
            if not match or not re.fullmatch(r"[a-zA-Z0-9_-]+", remote):
                return messagebox.showerror("Drive", "Confira a conexão e o link da pasta.")
            folder = match[1]
            if not messagebox.askyesno("Google Drive", f"Enviar todos os vídeos de {src}, inclusive "
                                       f"os sem redução, para {remote} na pasta {folder}?"):
                return
        stop.clear()
        lock(True)
        bar["value"] = 0
        stats.set("Preparando lote…")
        state.set("Lendo arquivos…")
        threading.Thread(target=process, args=(src, dst, remote, folder), daemon=True).start()

    def poll():
        for _ in range(100):
            try:
                kind, data = events.get_nowait()
            except queue.Empty:
                break
            if kind == "progress":
                percent, saved, sent, failed = data
                bar["value"] = percent
                stats.set(f"Economia de {saved:,} bytes   •   Drive {sent}   •   Falhas {failed}")
            if kind in ("log", "done"):
                log.configure(state="normal")
                log.insert("end", data + "\n")
                log.see("end")
                log.configure(state="disabled")
            if kind in ("status", "done"):
                state.set(data[:145])
            if kind == "done":
                lock(False)
        app.after(125, poll)

    actions = ttk.Frame(app)
    actions.grid(row=11, column=0, sticky="ew", pady=6)
    go = ttk.Button(actions, text="Otimizar pasta", style="Start.TButton", command=start)
    go.pack(side="right")
    widgets.append(go)
    cancel = ttk.Button(actions, text="Cancelar", state="disabled", command=stop.set)
    cancel.pack(side="right", padx=10)
    app.protocol("WM_DELETE_WINDOW", lambda: stop.set() if busy else app.destroy())
    poll()
    app.mainloop()


if __name__ == "__main__":
    main()
