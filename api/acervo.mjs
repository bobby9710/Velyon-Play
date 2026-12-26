import { createHmac, timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { api, catalogEntry, createGoogleDrive, parseFolders } from "../scripts/google-drive.mjs";
import { openTerabox, scanTerabox, teraboxEnabled } from "../scripts/terabox.mjs";

let client;
let indexed;
let expires = 0;
let indexing;
let lastAttempt = 0;
let indexGeneration = 0;
const INDEX_TTL = 60_000;
const RETRY_DELAY = 15_000;

function report(event, fields) {
  if (process.env.VELYON_ACERVO_DIAGNOSTICS === "1") console.info("[acervo]", event, fields);
}

function matches(value, expected) {
  return typeof value === "string" && Buffer.byteLength(value) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}

async function getIndex(drive, catalogRequest, refresh) {
  const started = Date.now();
  if (indexed && !catalogRequest && !indexed.unavailable) return indexed;
  if (indexed && started < expires && (!refresh || started - lastAttempt < RETRY_DELAY)) return indexed;
  if (indexing) return indexing;
  lastAttempt = started;
  const generation = ++indexGeneration;
  indexing = (async () => {
    const signal = AbortSignal.timeout(12_000);
    const results = new Map();
    const failures = [];
    if (drive) {
      const files = new Map();
      try {
        client ??= createGoogleDrive(JSON.parse(drive.credentials), { allowShortcuts: false });
        for (const folder of drive.folders) await client.scan(folder, new Set(), files, signal);
        for (const [id, entry] of files) results.set(id, entry);
      } catch {
        failures.push("Google Drive");
      }
    }
    if (teraboxEnabled) {
      const files = new Map();
      try {
        await scanTerabox(files, catalogEntry, signal);
        for (const [id, entry] of files) results.set(id, entry);
      } catch {
        failures.push("TeraBox");
      }
    }
    const warning = failures.length ? "Falha ao consultar " + failures.join(" e ") + ". Confira a autorização e a pasta." : undefined;
    report("index", { ms: Date.now() - started, failed: failures.length, timeout: signal.aborted });
    expires = Date.now() + (warning ? RETRY_DELAY : INDEX_TTL);
    if (generation !== indexGeneration) return indexed;
    if (warning) {
      if (indexed && !indexed.unavailable) {
        indexed = { ...indexed, warning };
        return indexed;
      }
      indexed = { files: new Map(), warning, unavailable: true };
      return indexed;
    }
    indexed = { files: new Map([...results].filter(([, {file}]) => /\.(mp4|webm)$/i.test(file.name))),
      unavailable: false };
    return indexed;
  })().finally(() => { if (generation === indexGeneration) indexing = undefined; });
  return indexing;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  const origin = req.headers.origin;
  const appOrigins = new Set(["https://localhost", "http://localhost", "capacitor://localhost"]);
  if (origin && appOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Range");
    res.setHeader("Access-Control-Expose-Headers", "Accept-Ranges, Content-Length, Content-Range");
    res.setHeader("Vary", "Origin");
  }
  if (req.method === "OPTIONS") {
    if (origin && !appOrigins.has(origin)) return res.status(403).end();
    return res.status(204).end();
  }
  const code = process.env.VELYON_DRIVE_ACCESS_CODE;
  const publicAccess = process.env.VELYON_DRIVE_PUBLIC === "1";
  const issues = [];
  if (!publicAccess) {
    if (!code?.trim()) issues.push("VELYON_DRIVE_ACCESS_CODE ausente");
    else if (code.length < 32) issues.push("VELYON_DRIVE_ACCESS_CODE precisa ter pelo menos 32 caracteres");
  }
  const credentials = process.env.VELYON_DRIVE_SERVICE_ACCOUNT_JSON;
  const driveIssues = [];
  if (!credentials?.trim()) driveIssues.push("VELYON_DRIVE_SERVICE_ACCOUNT_JSON ausente");
  else {
    try {
      const value = JSON.parse(credentials);
      if (typeof value?.client_email !== "string" || !value.client_email.includes("@") ||
        typeof value.private_key !== "string" || !value.private_key.includes("-----BEGIN PRIVATE KEY-----")) throw new Error();
    } catch { driveIssues.push("VELYON_DRIVE_SERVICE_ACCOUNT_JSON inválido"); }
  }
  let folders;
  try {
    folders = parseFolders(process.env.VELYON_DRIVE_FOLDERS);
    if (!folders.length) driveIssues.push("VELYON_DRIVE_FOLDERS ausente");
  } catch { driveIssues.push("VELYON_DRIVE_FOLDERS precisa conter links ou IDs de pasta válidos"); }
  const drive = driveIssues.length ? null : { credentials, folders };
  const configured = issues.length === 0 && !!(drive || teraboxEnabled);
  const teraboxIssues = [];
  if (!teraboxEnabled && (process.env.VELYON_TERABOX_TOKEN || process.env.VELYON_TERABOX_FOLDER)) {
    if (!process.env.VELYON_TERABOX_TOKEN?.trim()) teraboxIssues.push("VELYON_TERABOX_TOKEN ausente");
    if (!process.env.VELYON_TERABOX_FOLDER?.trim().startsWith("/")) teraboxIssues.push("VELYON_TERABOX_FOLDER precisa começar com /");
  }
  if (!drive && !teraboxEnabled) issues.push(...(teraboxIssues.length ? teraboxIssues : driveIssues));
  if (req.headers["sec-fetch-site"] === "cross-site" && (!origin || !appOrigins.has(origin))) {
    return res.status(403).end();
  }
  const query = new URL(req.url, "https://localhost").searchParams;
  if (req.method === "GET" && query.get("status") === "1") return res.json({ configured, issues, publicAccess });
  if (!configured) return res.status(404).end();
  if (publicAccess && !["GET", "HEAD"].includes(req.method)) return res.status(405).end();

  if (req.method === "POST" && query.get("lock") === "1") {
    res.setHeader("Set-Cookie", "__Host-velyon-drive=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=None");
    return res.status(204).end();
  }
  if (req.method === "POST") {
    if (!matches(req.headers.authorization, "Bearer " + code)) return res.status(401).end();
    const seconds = query.get("remember") === "1" ? 30 * 24 * 60 * 60 : 8 * 60 * 60;
    const expiry = String(Date.now() + seconds * 1000);
    const signature = createHmac("sha256", code).update(expiry).digest("hex");
    res.setHeader("Set-Cookie", "__Host-velyon-drive=" + expiry + "." + signature +
      "; Path=/; Max-Age=" + seconds + "; Secure; HttpOnly; SameSite=None");
    return res.status(204).end();
  }
  if (!["GET", "HEAD"].includes(req.method)) return res.status(405).end();
  if (!publicAccess) {
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)__Host-velyon-drive=(\d{13})\.([a-f0-9]{64})(?:;|$)/);
    if (!cookie || Number(cookie[1]) <= Date.now() ||
      !matches(cookie[2], createHmac("sha256", code).update(cookie[1]).digest("hex"))) return res.status(401).end();
  }

  const id = query.get("id");
  try {
    const { files, warning, unavailable } = await getIndex(drive, id === null, id === null && query.has("refresh"));
    if (res.destroyed) return;
    if (unavailable) return res.status(502).json({ error: warning });
    if (id === null && req.method === "HEAD") return res.end();
    if (id === null) return res.json({ items: [...files.values()].map(({ file, entry }) => ({
      ...entry, cloudDrive: true,
      image: file.thumbnailLink ? "/api/acervo?thumbnail=1&id=" + encodeURIComponent(file.id) : entry.image,
    })), warning: [warning, ...teraboxIssues].filter(Boolean).join(" ") || undefined });
    const file = files.get(id)?.file;
    if (!file) return res.status(404).end();
    if (query.get("thumbnail") === "1") {
      if (!file.thumbnailLink) return res.status(404).end();
      res.setHeader("Cache-Control", "private, no-store");
      const address = new URL(file.thumbnailLink);
      const trusted = address.hostname === "drive.google.com" || address.hostname.endsWith(".googleusercontent.com");
      if (address.protocol !== "https:" || !trusted || address.username || address.password || address.port) {
        return res.status(404).end();
      }
      if (req.method === "HEAD") {
        const thumbnail = await client.drive(address, { redirect: "error" });
        const type = thumbnail.headers.get("content-type")?.split(";")[0];
        if (!thumbnail.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type || "")) {
          await thumbnail.body?.cancel();
          return res.status(404).end();
        }
        res.setHeader("Content-Type", type);
        const length = thumbnail.headers.get("content-length");
        if (lengthPattern.test(length ?? "")) res.setHeader("Content-Length", length);
        await thumbnail.body?.cancel();
        return res.end();
      }
      const thumbnail = await client.drive(address, { redirect:"error" });
      const type = thumbnail.headers.get("content-type")?.split(";")[0];
      if (!thumbnail.ok || !thumbnail.body || !/^image\/(jpeg|png|webp|gif)$/.test(type || "")) {
        await thumbnail.body?.cancel();
        return res.status(404).end();
      }
      res.setHeader("Content-Type", type);
      await pipeline(Readable.fromWeb(thumbnail.body), res);
      return;
    }
    await streamMedia(req, res, file);
  } catch {
    if (!res.destroyed && !res.headersSent) res.status(502).end();
    else res.destroy();
  }
}

const rangePattern = /^bytes=(\d{0,16})-(\d{0,16})$/;
const lengthPattern = /^\d{1,20}$/;

function readRange(value) {
  const match = typeof value === "string" && value.match(rangePattern);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? BigInt(match[1]) : null;
  const end = match[2] ? BigInt(match[2]) : null;
  if (start === null ? end === 0n : end !== null && end < start) return null;
  return { start, end };
}

function validPartial(headers, request) {
  const match = headers.get("content-range")?.match(/^bytes (\d{1,20})-(\d{1,20})\/(\d{1,20})$/i);
  if (!match) return false;
  const [first, last, size] = match.slice(1).map(BigInt);
  if (first > last || last >= size) return false;
  const { start, end } = request;
  const expectedFirst = start ?? (end >= size ? 0n : size - end);
  const expectedLast = start === null || end === null || end >= size ? size - 1n : end;
  const length = headers.get("content-length");
  return first === expectedFirst && last === expectedLast &&
    (length === null || (lengthPattern.test(length) && BigInt(length) === last - first + 1n));
}

async function streamMedia(req, res, file) {
  const started = Date.now();
  const raw = req.method === "HEAD" ? undefined : req.headers.range;
  const requested = readRange(raw);
  const videoType = /\.webm$/i.test(file.name) ? "video/webm" : "video/mp4";
  const size = lengthPattern.test(file.size ?? "") ? String(file.size) : null;
  res.setHeader("Accept-Ranges", "bytes");
  if (raw !== undefined && (!requested || (size && requested.start !== null && requested.start >= BigInt(size)))) {
    if (size) res.setHeader("Content-Range", "bytes */" + size);
    return res.status(416).end();
  }
  if (req.method === "HEAD") {
    res.setHeader("Content-Type", videoType);
    if (size) res.setHeader("Content-Length", size);
    return res.end();
  }

  const stop = new AbortController();
  let outcome = "ok";
  let firstByte;
  let connected;
  let upstreamStatus;
  const abort = reason => {
    if (!stop.signal.aborted) {
      outcome = reason;
      stop.abort();
    }
  };
  const closed = () => { if (!res.writableFinished) abort("cancelled"); };
  res.once("close", closed);
  let timer = setTimeout(() => abort("opening-timeout"), 10_000);
  try {
    const upstream = file.teraboxId ? await openTerabox(file, raw, stop.signal) :
      await client.drive(api + "/" + file.id + "?alt=media&supportsAllDrives=true", {
        range: raw, keys: [{id:file.id, key:file.resourceKey}], signal: stop.signal, streaming: true,
      });
    connected = Date.now();
    upstreamStatus = upstream.status;
    clearTimeout(timer);
    if (stop.signal.aborted) {
      await upstream.body?.cancel();
      return;
    }
    const contentRange = upstream.headers.get("content-range");
    if (requested && upstream.status === 416) {
      outcome = "range-unsatisfied";
      await upstream.body?.cancel();
      if (/^bytes \*\/\d{1,20}$/i.test(contentRange ?? "")) res.setHeader("Content-Range", contentRange);
      else if (size) res.setHeader("Content-Range", "bytes */" + size);
      return res.status(416).end();
    }
    const contentType = upstream.headers.get("content-type") ?? "";
    if (upstream.status !== (requested ? 206 : 200) || !upstream.body ||
        /(?:text\/html|application\/json)/i.test(contentType) ||
        (requested && !validPartial(upstream.headers, requested))) {
      outcome = "upstream-error";
      await upstream.body?.cancel();
      return res.status(502).end();
    }
    res.statusCode = upstream.status;
    res.setHeader("Content-Type", videoType);
    if (requested) res.setHeader("Content-Range", contentRange);
    const length = upstream.headers.get("content-length");
    if (lengthPattern.test(length ?? "")) res.setHeader("Content-Length", length);

    // Time only a pending upstream read. A slow downstream may apply backpressure.
    const reader = upstream.body.getReader();
    async function* chunks() {
      try {
        while (true) {
          timer = setTimeout(() => abort("idle-timeout"), 20_000);
          const { done, value } = await reader.read();
          clearTimeout(timer);
          if (done) return;
          firstByte ??= Date.now();
          yield value;
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    }
    await pipeline(Readable.from(chunks(), { objectMode: false }), res, { signal: stop.signal });
  } catch {
    if (outcome === "ok") outcome = "upstream-error";
    if (!res.destroyed && !res.headersSent) res.status(outcome.endsWith("timeout") ? 504 : 502).end();
    else if (!res.destroyed) res.destroy();
  } finally {
    clearTimeout(timer);
    res.off("close", closed);
    report("media", { range: !!requested, outcome, upstreamStatus,
      connectMs: connected && connected - started, firstByteMs: firstByte && firstByte - started,
      transferMs: firstByte && Date.now() - firstByte, totalMs: Date.now() - started });
  }
}
