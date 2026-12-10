import { spawn } from "node:child_process";
import { sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { preview } from "vite";
import { openTerabox, scanTerabox, teraboxEnabled } from "./terabox.mjs";

const idPattern = /^[A-Za-z0-9_-]{10,150}$/;
const folderType = "application/vnd.google-apps.folder";
const shortcutType = "application/vnd.google-apps.shortcut";
const api = "https://www.googleapis.com/drive/v3/files";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const folders = (process.env.VELYON_DRIVE_FOLDERS || "").split(",").map(value => value.trim()).filter(Boolean).map(value => {
  if (idPattern.test(value)) return { id: value };
  const url = new URL(value);
  const id = url.pathname.match(/\/folders\/([A-Za-z0-9_-]+)\/?$/)?.[1];
  const key = url.searchParams.get("resourcekey");
  if (url.origin !== "https://drive.google.com" || !idPattern.test(id || "") ||
    (key && !idPattern.test(key))) throw new Error("Link de pasta inválido.");
  return { id, key };
});
if (folders.length && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  throw new Error("Configure GOOGLE_APPLICATION_CREDENTIALS para acessar o Google Drive.");
}
if (!folders.length && !teraboxEnabled) {
  throw new Error("Configure uma pasta do Google Drive ou do TeraBox no arquivo .env.drive.");
}
const credentials = folders.length && JSON.parse(await readFile(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));

let session;
let tokenRequest;
async function token() {
  if (session?.expires > Date.now() + 60000) return session.value;
  tokenRequest ??= (async () => {
    const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const body = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
      iss: credentials.client_email, aud: tokenEndpoint, iat: now, exp: now + 3600,
      scope: "https://www.googleapis.com/auth/drive.readonly",
    });
    const assertion = body + "." + sign("RSA-SHA256", Buffer.from(body), credentials.private_key).toString("base64url");
    const response = await fetch(tokenEndpoint, {
      method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error("Autenticação Google Drive falhou (HTTP " + response.status + ").");
    const data = await response.json();
    session = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
    return session.value;
  })().finally(() => { tokenRequest = undefined; });
  return tokenRequest;
}

async function drive(url, { keys = [], range, signal } = {}) {
  const headers = { Authorization: "Bearer " + await token() };
  const resources = keys.filter(item => item.key && idPattern.test(item.key)).map(item => item.id + "/" + item.key);
  if (resources.length) headers["X-Goog-Drive-Resource-Keys"] = resources.join(",");
  if (range) headers.Range = range;
  return fetch(url, { headers, signal: signal || AbortSignal.timeout(25000) });
}

const fields = "id,name,mimeType,resourceKey,capabilities(canDownload),videoMediaMetadata(durationMillis),shortcutDetails(targetId,targetMimeType,targetResourceKey)";
const episodePattern = /\bS(\d{1,3})[ ._-]*E(\d{1,4})\b/i;
function titleOf(value) {
  return value.replace(/[._]+/g, " ").replace(/\s+/g, " ").trim();
}

function catalogEntry(file, context) {
  const episode = file.name.match(episodePattern);
  const provider = file.provider || "Google Drive";
  const name = file.name.replace(/\.[^.]+$/, "");
  const duration = Number(file.videoMediaMetadata?.durationMillis) / 60000;
  if (Number.isFinite(duration) && duration < (episode ? 18 : 40)) return;
  const title = titleOf(episode ? name.slice(episode.index + episode[0].length).replace(/^[ ._-]+/, "") : name);
  const seriesTitle = episode && titleOf(name.slice(0, episode.index).replace(/[ ._-]+$/, "")) || titleOf(context.name || "Série do Drive");
  return {
    id: "drive-" + file.id, title: title || (episode ? "Episódio " + Number(episode[2]) : file.name),
    kind: episode ? "Série" : "Filme", genre: provider,
    description: "Arquivo da sua pasta no " + provider + ".", image: "/favicon.svg",
    driveId: file.id, durationMinutes: Number.isFinite(duration) ? Math.round(duration) : undefined,
    ...(episode && {
      seriesId: "cloud-series-" + provider + ":" + (context.seriesId || context.id) + ":" + seriesTitle, seriesTitle,
      season: Number(episode[1]), episode: Number(episode[2]),
    }),
  };
}

async function scan(root, visited, files) {
  const queue = [root];
  while (queue.length) {
    const current = queue.shift();
    if (visited.has(current.id)) continue;
    if (visited.size >= 2000 || files.size >= 5000) throw new Error("Limite do acervo atingido. Configure uma pasta menor.");
    visited.add(current.id);
    let pageToken;
    do {
      const url = new URL(api);
      url.search = new URLSearchParams({
        q: "'" + current.id + "' in parents and trashed = false", pageSize: "100",
        fields: "nextPageToken,files(" + fields + ")", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
        ...(pageToken && { pageToken }),
      });
      const response = await drive(url, { keys: [current] });
      if (!response.ok) {
        await response.body?.cancel();
        if (current !== root && [403, 404].includes(response.status)) break;
        throw new Error("Falha ao ler pasta no Google Drive (HTTP " + response.status + ").");
      }
      const data = await response.json();
      for (let file of data.files || []) {
        if (file.mimeType === shortcutType) {
          const target = file.shortcutDetails;
          if (!idPattern.test(target?.targetId || "")) continue;
          if (target.targetMimeType !== folderType) {
            const metadata = await drive(api + "/" + target.targetId + "?supportsAllDrives=true&fields=" + encodeURIComponent(fields),
              { keys: [{ id: target.targetId, key: target.targetResourceKey }] });
            if (!metadata.ok) { await metadata.body?.cancel(); continue; }
            file = await metadata.json();
          } else {
            file = { id: target.targetId, name: file.name, mimeType: folderType, resourceKey: target.targetResourceKey };
          }
        }
        if (!idPattern.test(file.id)) continue;
        if (file.mimeType === folderType) {
          const seasonFolder = /^(?:season|temporada|s)\s*\d+$/i.test(file.name);
          queue.push({ id: file.id, key: file.resourceKey, name: seasonFolder ? current.name : file.name,
            seriesId: seasonFolder ? current.id : file.id });
        } else if (file.capabilities?.canDownload && (/^video\//.test(file.mimeType) || /\.(mkv|mp4|webm|avi|mov|m4v)$/i.test(file.name))) {
          const entry = catalogEntry(file, current);
          if (entry) files.set(file.id, { file, entry });
        }
      }
      pageToken = data.nextPageToken;
    } while (pageToken);
  }
}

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
