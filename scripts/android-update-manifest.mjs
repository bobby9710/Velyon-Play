import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const allowed = /^(?:index\.html|[A-Za-z0-9][A-Za-z0-9._-]*\.(?:json|svg|webmanifest|js)|(?:assets|covers)\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:js|css|json|svg|png|jpe?g|webp|woff2))$/;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

async function list(path = "") {
  const entries = await readdir(join(root, path), { withFileTypes: true });
  return (await Promise.all(entries.map(entry => {
    const relative = path + entry.name;
    if (entry.isDirectory()) return ["assets", "covers"].includes(relative) ? list(relative + "/") : [];
    return entry.isFile() && relative !== "android-update.json" && allowed.test(relative) ? [relative] : [];
  }))).flat();
}

const version = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")).version;
const paths = (await list()).sort();
const files = await Promise.all(paths.map(async path => {
  const bytes = await readFile(join(root, path));
  return { path, bytes: bytes.length, sha256: hash(bytes) };
}));
const total = files.reduce((sum, file) => sum + file.bytes, 0);
if (!paths.includes("index.html") || !paths.some(path => /^assets\/index-.*\.js$/.test(path)) ||
    total > 20 * 1024 * 1024 || files.length > 300) {
  throw new Error("Pacote web incompatível com o atualizador Android.");
}
const manifest = { protocol: 1, version, files };
const revision = hash(JSON.stringify(manifest));
await writeFile(join(root, "android-update.json"), JSON.stringify({ revision, ...manifest }) + "\n");
