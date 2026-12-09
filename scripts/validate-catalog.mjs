import { readFile } from "node:fs/promises";
import { parseCatalog } from "../src/catalogValidation.ts";

const manifest = JSON.parse(await readFile(new URL("../public/catalog.json", import.meta.url), "utf8"));
const items = parseCatalog(manifest, "https://example.invalid/catalog.json");
console.log("Catálogo validado:", items.length, "títulos.");
