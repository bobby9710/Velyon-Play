import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { preview } from "vite";
import { openTerabox, scanTerabox, teraboxEnabled } from "./terabox.mjs";

import { api, catalogEntry, createGoogleDrive, parseFolders } from "./google-drive.mjs";

const folders = parseFolders(process.env.VELYON_DRIVE_FOLDERS);
if (folders.length && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  throw new Error("Configure GOOGLE_APPLICATION_CREDENTIALS para acessar o Google Drive.");
}
if (!folders.length && !teraboxEnabled) {
  throw new Error("Configure uma pasta do Google Drive ou do TeraBox no arquivo .env.drive.");
}
const credentials = folders.length && JSON.parse(await readFile(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));

const { drive, scan } = createGoogleDrive(credentials);

let indexed = new Map();
let updatedAt = 0;
let pendingIndex;
let warning = "";
async function index(force) {
  if (!force && updatedAt > Date.now() - 60000) return;
  pendingIndex ??= (async () => {
    const fresh = new Map();
    const errors = [];
    for (const folder of folders) {
      const files = new Map();
      try {
        await scan(folder, new Set(), files);
        for (const [id, entry] of files) fresh.set(id, entry);
      } catch (error) {
        errors.push(error.message);
      }
    }
    if (teraboxEnabled) {
      const files = new Map();
      try {
        await scanTerabox(files, catalogEntry);
        for (const [id, entry] of files) fresh.set(id, entry);
      } catch (error) {
        errors.push(error.message);
      }
    }
    if (errors.length === folders.length + Number(teraboxEnabled)) throw new Error(errors[0]);
    indexed = fresh;
    warning = errors.join(" ");
    updatedAt = Date.now();
  })().finally(() => { pendingIndex = undefined; });
  await pendingIndex;
}

let conversions = 0;
async function stream(req, res, file, convert) {
  const stop = new AbortController();
  const cancel = () => stop.abort();
  res.once("close", cancel);
  try {
    if (convert && conversions >= 2) { res.writeHead(503).end(); return; }
    const range = !convert && /^bytes=(?:\d+-\d*|-\d+)$/.test(req.headers.range || "") ? req.headers.range : undefined;
    const upstream = file.teraboxId ? await openTerabox(file, range, stop.signal) : await drive(api + "/" + file.id + "?alt=media&supportsAllDrives=true", {
      keys: [{ id: file.id, key: file.resourceKey }], range,
      signal: stop.signal,
    });
    const contentType = upstream.headers.get("content-type") || "";
    if (!upstream.ok || !upstream.body || /(?:text\/html|application\/json)/i.test(contentType) ||
        (range && upstream.status !== 206)) {
      const contentRange = upstream.headers.get("content-range");
      await upstream.body?.cancel();
      res.writeHead(upstream.ok ? 502 : upstream.status, contentRange ? { "Content-Range": contentRange } : {}).end();
      return;
    }
    if (!convert) {
      const headers = { "Content-Type": /\.webm$/i.test(file.name) ? "video/webm" : "video/mp4" };
      for (const key of ["content-length", "content-range"]) {
        const value = upstream.headers.get(key);
        if (value) headers[key] = value;
      }
      res.writeHead(upstream.status, { ...headers, "Accept-Ranges": "bytes" });
      await pipeline(Readable.fromWeb(upstream.body), res);
      return;
    }

    if (conversions >= 2) { await upstream.body.cancel(); res.writeHead(503).end(); return; }
    conversions++;
    try {
      const process = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", "pipe:0",
        "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "veryfast",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2",
        "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-frag_duration", "1000000",
        "-f", "mp4", "pipe:1"], { signal: stop.signal, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
      const exited = new Promise(resolve => {
        process.once("error", () => resolve());
        process.once("close", resolve);
      });
      const input = pipeline(Readable.fromWeb(upstream.body), process.stdin).catch(() => {});
      for await (const chunk of process.stdout) {
        if (!res.headersSent) res.writeHead(200, { "Content-Type": "video/mp4" });
        if (!res.write(chunk)) await new Promise(resolve => {
          const done = () => { res.off("drain", done); res.off("close", done); resolve(); };
          res.once("drain", done);
          res.once("close", done);
        });
        if (res.destroyed) break;
      }
      await Promise.all([input, exited]);
      if (!res.headersSent && !res.destroyed) res.writeHead(502);
      res.end();
    } finally {
      conversions--;
    }
  } finally {
    cancel();
    res.off("close", cancel);
  }
}

const port = Number(process.env.VELYON_DRIVE_PORT || 4180);
async function handler(req, res, next) {
  const url = new URL(req.url, "http://127.0.0.1");
  if (!url.pathname.startsWith("/api/drive/")) return next();
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers.host !== "127.0.0.1:" + port || req.headers["sec-fetch-site"] === "cross-site" ||
      (req.headers.origin && req.headers.origin !== "http://127.0.0.1:" + port)) return res.writeHead(403).end();
  if (req.method !== "GET") return res.writeHead(405).end();
  try {
    if (url.pathname === "/api/drive/catalog") {
      await index(url.searchParams.has("refresh"));
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ items: [...indexed.values()].map(value => value.entry), warning }));
    }
    const id = url.pathname.match(/^\/api\/drive\/video\/([A-Za-z0-9_-]+)$/)?.[1];
    if (!id) return res.writeHead(404).end();
    await index(false);
    const file = indexed.get(id)?.file;
    if (!file) return res.writeHead(404).end();
    await stream(req, res, file, url.searchParams.has("convert") || !/\.(mp4|m4v|webm)$/i.test(file.name));
  } catch (error) {
    if (res.destroyed) return;
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({ error: error.message }));
  }
}

const server = await preview({
  preview: { host: "127.0.0.1", port, strictPort: true },
  plugins: [{ name: "velyon-drive", configurePreviewServer(server) { server.middlewares.use(handler); } }],
});
server.printUrls();
