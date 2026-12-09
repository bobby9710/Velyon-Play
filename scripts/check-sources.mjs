import { readFile } from "node:fs/promises";

const urls = new Map();
for (const file of ["catalog.json", "catalog-mirrors.json"]) {
  const { items } = JSON.parse(await readFile(new URL("../public/" + file, import.meta.url), "utf8"));
  for (const { id, image, stream, sources = [] } of items) {
    urls.set(image, { id, kind: "image" });
    for (const url of [stream, ...sources]) urls.set(url, { id, kind: "video" });
  }
}

let failed = 0;
const entries = Array.from(urls);
for (let offset = 0; offset < entries.length; offset += 8) {
  await Promise.all(entries.slice(offset, offset + 8).map(async ([url, { id, kind }]) => {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(12000),
        headers: kind === "video" ? { Range: "bytes=0-1023" } : {},
      });
      const type = response.headers.get("content-type") || "";
      await response.body?.cancel();
      const valid = kind === "image" ? type.startsWith("image/") : /video\/|mpegurl|octet-stream/i.test(type);
      if (!response.ok || !valid) throw new Error("HTTP " + response.status + " " + type);
      console.log("OK", id, kind, new URL(url).hostname);
    } catch (error) {
      failed++;
      console.error("FAIL", id, kind, new URL(url).hostname, String(error));
    }
  }));
}
console.log("Falhas:", failed);
if (failed) process.exitCode = 1;
