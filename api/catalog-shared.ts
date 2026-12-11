import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { MongoClient, MongoServerError, MongoServerSelectionError, type Collection } from "mongodb";
import { parseSharedCatalog, type SharedCatalog } from "../src/sharedCatalog.ts";

type CatalogCollection = Pick<Collection<SharedCatalog & { _id: string }>, "findOne" | "updateOne">;
type Request = IncomingMessage & { body?: unknown };
type Response = ServerResponse & {
  status(code: number): Response;
  json(value: unknown): void;
};

let client: MongoClient | undefined;
const empty: SharedCatalog = { version: 1, revision: 0, items: [] };
const digest = (value: string) => createHash("sha256").update(value).digest();

export function createHandler(openCollection: (uri: string) => CatalogCollection) {
  return async function handler(req: Request, res: Response) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).end();
    }

    const uri = process.env.VELYON_MONGODB_URI?.trim();
    const auth = req.headers.authorization;
    if (req.method === "POST" || auth) {
      const key = process.env.VELYON_CATALOG_ADMIN_KEY;
      if (!uri) return res.status(503).json({ error: "VELYON_MONGODB_URI ausente nesta implantação da Vercel." });
      if (!key || key.length < 32) return res.status(503).json({
        error: "VELYON_CATALOG_ADMIN_KEY ausente ou com menos de 32 caracteres nesta implantação da Vercel.",
      });
      if (typeof auth !== "string" || !auth.startsWith("Bearer ") ||
          !timingSafeEqual(digest(auth.slice(7)), digest(key))) {
        return res.status(401).json({ error: "Chave de administração inválida." });
      }
    }
    if (!uri) return res.json(empty);

    let next: SharedCatalog | undefined;
    if (req.method === "POST") {
      try {
        const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
        if (!raw) return res.status(400).json({ error: "Envie o catálogo para publicar." });
        if (Buffer.byteLength(raw) > 1024 * 1024) {
          return res.status(413).json({ error: "O catálogo ultrapassou o limite de 1 MB." });
        }
        next = parseSharedCatalog(JSON.parse(raw));
      } catch (error) {
        return res.status(400).json({ error: error instanceof Error ? error.message : "Catálogo inválido." });
      }
    }

    const _id = "catalog-" + (process.env.VERCEL_ENV || "development");
    try {
      const collection = openCollection(uri);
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
        if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
      }
      return res.status(409).json({ error: "O catálogo mudou em outra sessão. Atualize a lista antes de salvar novamente." });
    } catch (error) {
      if (error instanceof MongoServerError && (error.code === 13 || error.code === 18 || error.code === 8000)) {
        return res.status(503).json({ error: "O Atlas recusou o acesso. Confira as credenciais e as permissões do usuário na base velyon_play." });
      }
      if (error instanceof MongoServerSelectionError) {
        return res.status(503).json({ error: "O Velyon não conseguiu alcançar o cluster. Confira o endereço do cluster e o acesso de rede no Atlas." });
      }
      return res.status(503).json({ error: "O Velyon não conseguiu acessar o MongoDB." });
    }
  };
}

export default createHandler(uri => {
  client ??= new MongoClient(uri, {
    serverSelectionTimeoutMS: 5_000,
    maxPoolSize: 5,
  });
  return client.db("velyon_play").collection<SharedCatalog & { _id: string }>("shared_catalogs");
});
