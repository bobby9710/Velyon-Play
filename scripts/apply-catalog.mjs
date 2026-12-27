import { readFile, rename, writeFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { parseCatalog } from "../src/catalogValidation.ts";

const [source, mode] = process.argv.slice(2);
if (!source || (mode && mode !== "--apply")) {
  console.error("Uso: node scripts/apply-catalog.mjs arquivo.json [--apply]");
  process.exitCode = 1;
} else {
  const target = new URL("../public/catalog.json", import.meta.url);
  const raw = JSON.parse(await readFile(source, "utf8"));
  const next = parseCatalog(raw, "https://example.invalid/catalog.json");
  const current = parseCatalog(JSON.parse(await readFile(target, "utf8")), "https://example.invalid/catalog.json");
  const previous = new Map(current.map(item => [item.id, JSON.stringify(item)]));
  const updated = new Set(next.map(item => item.id));
  console.log(JSON.stringify({
    novos: next.filter(item => !previous.has(item.id)).map(item => item.title),
    alterados: next.filter(item => previous.has(item.id) && previous.get(item.id) !== JSON.stringify(item)).map(item => item.title),
    removidos: current.filter(item => !updated.has(item.id)).map(item => item.title),
  }, null, 2));
  if (mode === "--apply") {
    const temporary = new URL(target.href + "." + randomUUID() + ".tmp");
    try {
      await writeFile(temporary, JSON.stringify(raw, null, 2) + "\n", {flag:"wx"});
      await rename(temporary, target);
    } finally { await rm(temporary,{force:true}); }
  }
}
