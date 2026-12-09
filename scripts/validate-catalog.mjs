import { readFile } from "node:fs/promises";
import { parseCatalog } from "../src/catalogValidation.ts";

for (const file of ["catalog.json", "catalog-mirrors.json"]) {
  const manifest = JSON.parse(await readFile(new URL("../public/" + file, import.meta.url), "utf8"));
  const items = parseCatalog(manifest, "https://example.invalid/" + file);
  console.log("Catálogo validado:", file, items.length, "títulos.");
}
