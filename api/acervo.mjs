import { createHmac, timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { api, catalogEntry, createGoogleDrive, parseFolders } from "../scripts/google-drive.mjs";
import { openTerabox, scanTerabox, teraboxEnabled } from "../scripts/terabox.mjs";

let client;
let indexed;
let expires = 0;
let indexing;

function matches(value, expected) {
  return typeof value === "string" && Buffer.byteLength(value) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}

async function getIndex(drive, force) {
  if (!force && indexed && Date.now() < expires) return indexed;
  indexing ??= (async () => {
    const results = new Map();
    const failures = [];
    if (drive) {
      const files = new Map();
      try {
        client ??= createGoogleDrive(JSON.parse(drive.credentials), { allowShortcuts: false });
        for (const folder of drive.folders) await client.scan(folder, new Set(), files);
        for (const [id, entry] of files) results.set(id, entry);
      } catch {
        failures.push("Google Drive");
      }
    }
    if (teraboxEnabled) {
      const files = new Map();
      try {
        await scanTerabox(files, catalogEntry);
        for (const [id, entry] of files) results.set(id, entry);
      } catch {
        failures.push("TeraBox");
      }
    }
    const warning = failures.length ? "Falha ao consultar " + failures.join(" e ") + ". Confira a autorização e a pasta." : undefined;
    indexed = { files: new Map([...results].filter(([, {file}]) => /\.(mp4|webm)$/i.test(file.name))), warning,
      unavailable: failures.length === Number(!!drive) + Number(teraboxEnabled) };
    expires = Date.now() + (warning ? 5000 : 60_000);
    return indexed;
  })().finally(() => { indexing = undefined; });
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
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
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
  if (publicAccess && req.method !== "GET") return res.status(405).end();

  if (req.method === "POST" && query.get("lock") === "1") {
    res.setHeader("Set-Cookie", "__Host-velyon-drive=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict");
    return res.status(204).end();
  }
  if (req.method === "POST") {
    if (!matches(req.headers.authorization, "Bearer " + code)) return res.status(401).end();
    const seconds = query.get("remember") === "1" ? 30 * 24 * 60 * 60 : 8 * 60 * 60;
    const expiry = String(Date.now() + seconds * 1000);
    const signature = createHmac("sha256", code).update(expiry).digest("hex");
    res.setHeader("Set-Cookie", "__Host-velyon-drive=" + expiry + "." + signature +
      "; Path=/; Max-Age=" + seconds + "; Secure; HttpOnly; SameSite=Strict");
    return res.status(204).end();
  }
  if (req.method !== "GET") return res.status(405).end();
  if (!publicAccess) {
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)__Host-velyon-drive=(\d{13})\.([a-f0-9]{64})(?:;|$)/);
    if (!cookie || Number(cookie[1]) <= Date.now() ||
      !matches(cookie[2], createHmac("sha256", code).update(cookie[1]).digest("hex"))) return res.status(401).end();
  }

  const id = query.get("id");
  try {
    const { files, warning, unavailable } = await getIndex(drive, id === null && query.has("refresh"));
    if (unavailable) return res.status(502).json({ error: warning });
    if (id === null) return res.json({ items: [...files.values()].map(({ file, entry }) => ({
      ...entry, cloudDrive: true,
      image: file.thumbnailLink ? "/api/acervo?thumbnail=1&id=" + encodeURIComponent(file.id) : entry.image,
    })), warning: [warning, ...teraboxIssues].filter(Boolean).join(" ") || undefined });
    const file = files.get(id)?.file;
    if (!file) return res.status(404).end();
    if (query.get("thumbnail") === "1") {
      if (!file.thumbnailLink) return res.status(404).end();
      const address = new URL(file.thumbnailLink);
      const trusted = address.hostname === "drive.google.com" || address.hostname.endsWith(".googleusercontent.com");
      if (address.protocol !== "https:" || !trusted || address.username || address.password || address.port) {
        return res.status(404).end();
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
    const range = req.headers.range;
    if (range && !/^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/.test(range)) return res.status(416).end();
    const stop = new AbortController();
    res.once("close", () => stop.abort());
    const upstream = file.teraboxId ? await openTerabox(file, range, stop.signal) :
      await client.drive(api + "/" + file.id + "?alt=media&supportsAllDrives=true", {
      range, keys: [{id:file.id, key:file.resourceKey}], signal: stop.signal,
    });
    const contentType = upstream.headers.get("content-type") ?? "";
    if (!upstream.ok || !upstream.body || /(?:text\/html|application\/json)/i.test(contentType) ||
        (range && upstream.status !== 206)) {
      await upstream.body?.cancel();
      return res.status(upstream.status === 416 ? 416 : 502).end();
    }
    res.statusCode = upstream.status;
    res.setHeader("Content-Type", /\.webm$/i.test(file.name) ? "video/webm" : "video/mp4");
    res.setHeader("Accept-Ranges", "bytes");
    for (const key of ["content-range", "content-length"]) {
      const value = upstream.headers.get(key);
      if (value) res.setHeader(key, value);
    }
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    if (!res.destroyed && !res.headersSent) res.status(502).end();
    else res.destroy();
  }
}
