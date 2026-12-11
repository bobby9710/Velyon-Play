import { catalogAdminAuthorized } from "../scripts/catalog-admin-auth.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { MongoAPIError, MongoClient, MongoError, MongoInvalidArgumentError, MongoNetworkError, MongoParseError, MongoServerError,
  MongoServerSelectionError, type Collection } from "mongodb";
import { parseSharedCatalog, type SharedCatalog } from "../src/sharedCatalog.ts";

type CatalogCollection = Pick<Collection<SharedCatalog & { _id: string }>, "findOne" | "updateOne">;
type Request = IncomingMessage & { body?: unknown };
type Response = ServerResponse & {
  status(code: number): Response;
  json(value: unknown): void;
};

let client: MongoClient | undefined;
const empty: SharedCatalog = { version: 1, revision: 0, items: [] };

const optionalStoredFields = new Set([
  "stream", "youtubeId", "durationMinutes", "seriesId", "seriesTitle",
  "season", "episode", "audioLanguages", "subtitleLanguages",
]);

function readStoredCatalog(stored: SharedCatalog): SharedCatalog {
  // Earlier saves serialized omitted optional fields as BSON null.
  const items = stored.items.map(item => Object.fromEntries(Object.entries(item)
    .filter(([field, value]) => value !== null || !optionalStoredFields.has(field))));
  return parseSharedCatalog({ ...stored, items });
}

async function initializeProductionCatalog(collection: CatalogCollection) {
  const production = { _id: "catalog-production" };
  const projection = { projection: { _id: 0 } };
  const stored = await collection.findOne(production, projection);
  if (stored) return stored;

  const preview = await collection.findOne({ _id: "catalog-preview" }, projection);
  if (!preview?.items.length) return null;
  const snapshot = readStoredCatalog(preview);
  // Seed the production catalog once without overwriting an existing publication.
  try {
    await collection.updateOne(production, { $setOnInsert: { ...snapshot, revision: 1 } },
      { upsert: true, ignoreUndefined: true });
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
  }
  return collection.findOne(production, projection);
}

function connectionError(error: unknown): string {
  // The URI parser ships its own MongoParseError class outside the driver hierarchy.
  if ((error instanceof Error && error.name === "MongoParseError") ||
      error instanceof MongoInvalidArgumentError || error instanceof URIError) {
    return "VELYON_MONGODB_URI inválida. Use a URI de Connect → Drivers no Atlas, com a senha preenchida e os caracteres especiais codificados.";
  }
  if (error instanceof MongoServerError) {
    if (error.code === 13 || error.codeName === "Unauthorized") {
      return "O MongoDB recusou a operação. Confira se o usuário tem permissão readWrite na base velyon_play.";
    }
    if (error.code === 18 || error.code === 8000 || error.codeName === "AuthenticationFailed") {
      return "O Atlas recusou as credenciais. Confira o usuário do banco, a senha e o cluster da URI.";
    }
  }
  const cause = error instanceof Error && error.cause ? error.cause : error;
  const code = cause instanceof Error && "code" in cause ? cause.code : undefined;
  if (code === "ENOTFOUND" || code === "ENODATA" || code === "EAI_AGAIN" || code === "ESERVFAIL") {
    return "O endereço do cluster não respondeu no DNS. Confira o endereço com Connect → Drivers no Atlas.";
  }
  if (error instanceof MongoServerSelectionError || error instanceof MongoNetworkError) {
    return "O Velyon não conseguiu alcançar o cluster. Confira se ele está ativo e se a IP Access List do Atlas permite a saída da Vercel.";
  }
  if (error instanceof MongoAPIError) {
    return "O driver rejeitou uma opção da conexão. Compare VELYON_MONGODB_URI com a URI de Connect → Drivers no Atlas.";
  }
  return "O MongoDB falhou durante a operação do catálogo. Confira os logs desta função na Vercel.";
}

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
      if (!catalogAdminAuthorized(auth, key)) {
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
      if (/<[^>]+>/.test(uri)) throw new MongoParseError("Connection string contains a placeholder");
      const collection = openCollection(uri);
      const production = _id === "catalog-production" ? await initializeProductionCatalog(collection) : null;
      if (!next) {
        const stored = _id === "catalog-production" ? production : await collection.findOne({ _id }, { projection: { _id: 0 } });
        return res.json(stored ? readStoredCatalog(stored) : empty);
      }
      const revision = next.revision;
      next.revision++;
      try {
        const result = await collection.updateOne(
          { _id, revision }, { $set: next }, { upsert: revision === 0, ignoreUndefined: true },
        );
        if (result.matchedCount || result.upsertedCount) return res.json(next);
      } catch (error) {
        if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
      }
      return res.status(409).json({ error: "O catálogo mudou em outra sessão. Atualize a lista antes de salvar novamente." });
    } catch (error) {
      const diagnostic = connectionError(error);
      const kind = error instanceof MongoError ? error.name : "UnexpectedError";
      const code = error instanceof MongoError && typeof error.code === "number" ? error.code : undefined;
      console.warn("[catalog-shared]", { kind, code, diagnostic });
      return res.status(503).json({ error: auth ? diagnostic : "Catálogo compartilhado indisponível." });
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
