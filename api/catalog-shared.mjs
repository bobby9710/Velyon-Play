import { createHash, timingSafeEqual } from "node:crypto";
import { MongoClient } from "mongodb";
import { parseSharedCatalog } from "../src/sharedCatalog.ts";

let client;
const empty = { version: 1, revision: 0, items: [] };
const digest = value => createHash("sha256").update(value).digest();

export function createHandler(openCollection) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).end();
    }

    const auth = req.headers.authorization;
    if (req.method === "POST" || auth) {
      const key = process.env.VELYON_CATALOG_ADMIN_KEY;
      if (!key || key.length < 32 || !process.env.VELYON_MONGODB_URI) {
        return res.status(503).json({ error: "Configure o MongoDB e a chave de administração na Vercel." });
      }
      if (typeof auth !== "string" || !auth.startsWith("Bearer ") ||
          !timingSafeEqual(digest(auth.slice(7)), digest(key))) {
        return res.status(401).json({ error: "Chave de administração inválida." });
      }
    }
    if (!process.env.VELYON_MONGODB_URI) return res.json(empty);

    let next;
    if (req.method === "POST") {
      try {
        const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
        if (Buffer.byteLength(raw) > 1024 * 1024) {
          return res.status(413).json({ error: "O catálogo ultrapassou o limite de 1 MB." });
        }
        next = parseSharedCatalog(JSON.parse(raw));
      } catch (error) {
        return res.status(400).json({ error: "Catálogo inválido. " + error.message });
      }
    }

    const _id = "catalog-" + (process.env.VERCEL_ENV || "development");
    try {
      const collection = openCollection();
      if (!next) {
        const stored = await collection.findOne({ _id }, { projection: { _id: 0 } });
        return res.json(stored ?? empty);
      }
      const revision = next.revision;
      next.revision++;
      try {
        const result = await collection.updateOne({ _id, revision }, { $set: next }, { upsert: revision === 0 });
        if (result.matchedCount || result.upsertedCount) return res.json(next);
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
      return res.status(409).json({ error: "O catálogo mudou em outra sessão. Atualize a lista antes de salvar novamente." });
    } catch {
      return res.status(503).json({ error: "O Velyon não conseguiu acessar o MongoDB." });
    }
  };
}

export default createHandler(() => {
  client ??= new MongoClient(process.env.VELYON_MONGODB_URI, {
    serverSelectionTimeoutMS: 5_000,
    maxPoolSize: 5,
  });
  return client.db("velyon_play").collection("shared_catalogs");
});
