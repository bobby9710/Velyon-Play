import { readFile } from "node:fs/promises";
import { parseCatalog } from "../src/catalogValidation.ts";

for (const file of ["catalog.json", "catalog-mirrors.json"]) {
  const manifest = JSON.parse(await readFile(new URL("../public/" + file, import.meta.url), "utf8"));
  const items = parseCatalog(manifest, "https://example.invalid/" + file);
  const episodes = new Set();
  for (const item of items) {
    if (!item.seriesId) continue;
    const key = JSON.stringify([item.kind, item.seriesId, item.season, item.episode]);
    if (episodes.has(key)) throw new Error("Episódio duplicado em " + item.id);
    episodes.add(key);
  }
  console.log("Catálogo validado:", file, items.length, "títulos.");
}
