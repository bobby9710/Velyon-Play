import { createHmac, timingSafeEqual } from "node:crypto";
import { catalogAdminAuthorized } from "../scripts/catalog-admin-auth.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { MongoAPIError, MongoClient, MongoError, MongoInvalidArgumentError, MongoNetworkError, MongoParseError, MongoServerError,
  MongoServerSelectionError, type Collection } from "mongodb";
import { parseSharedCatalog, sharedCatalogMaxBytes, sharedCatalogSizeError, type SharedCatalog } from "../src/sharedCatalog.ts";
import { catalogDeltaLimit, catalogLegacyLimit, catalogProtocolHeader, catalogProtocolVersion, catalogKinds, type CatalogKind } from "../src/catalogProtocol.ts";
import type {SearchKind} from "../src/discoverySearch.ts";
import { CatalogError, CatalogStore, assertLegacyFits, readStoredCatalog } from "../scripts/catalog-store.ts";
export {readStoredCatalog};

type CatalogCollection = Pick<Collection<SharedCatalog & { _id: string }>, "findOne" | "updateOne">;
type Request = IncomingMessage & { body?: unknown };
type Response = ServerResponse & {
  status(code: number): Response;
  json(value: unknown): void;
};

let client: MongoClient | undefined;
const empty: SharedCatalog = { version: 1, revision: 0, items: [] };
const appOrigins = new Set(["https://localhost", "http://localhost", "capacitor://localhost"]);

// Follow the same access policy as /api/acervo for private library metadata.
function driveVisible(req: Request) {
  if (process.env.VELYON_DRIVE_PUBLIC === "1") return true;
  const code = process.env.VELYON_DRIVE_ACCESS_CODE;
  const cookie = req.headers.cookie?.match(/(?:^|;\s*)__Host-velyon-drive=(\d{13})\.([a-f0-9]{64})(?:;|$)/);
  if (!code || code.length < 32 || !cookie || Number(cookie[1]) <= Date.now()) return false;
  return timingSafeEqual(Buffer.from(cookie[2], "hex"), createHmac("sha256", code).update(cookie[1]).digest());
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

export function createHandler(openCollection: (uri: string) => CatalogCollection, openStore?: (uri:string,scope:string)=>CatalogStore) {
  return async function handler(req: Request, res: Response) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const origin = req.headers.origin;
    if (origin && appOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, "+catalogProtocolHeader);
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") {
      if (origin && !appOrigins.has(origin)) return res.status(403).end();
      return res.status(204).end();
    }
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

    const modern = req.headers[catalogProtocolHeader.toLowerCase()] === catalogProtocolVersion;
    let next: SharedCatalog | undefined;
    let body: unknown;
    if (req.method === "POST") {
      try {
        const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
        if (!raw) return res.status(400).json({ error: "Envie o catálogo para publicar." });
        if (Buffer.byteLength(raw) > sharedCatalogMaxBytes) {
          return res.status(413).json({ error: modern ? catalogDeltaLimit : sharedCatalogSizeError });
        }
        body = JSON.parse(raw);
        if (!modern || (body as {format?:number}|null)?.format !== 2) next = parseSharedCatalog(body);
        else if (!Number.isSafeInteger((body as {revision:number}).revision) || (body as {revision:number}).revision < 0) throw new Error("Revisão inválida.");
      } catch (error) {
        return res.status(400).json({ error: error instanceof Error ? error.message : "Catálogo inválido." });
      }
    }

    const _id = "catalog-" + (process.env.VERCEL_ENV || "development");
    try {
      if (/<[^>]+>/.test(uri)) throw new MongoParseError("Connection string contains a placeholder");
      if (openStore) {
        const store = openStore(uri,_id);
        const result = await store.transaction(async session => {
          const query=new URL(req.url||"/api/catalog-shared","https://localhost").searchParams;
          if(req.method==="POST"){
            if(query.has("kind")||query.has("search"))throw new CatalogError(400,"Consultas por categoria não aceitam publicações.");
            return store.mutate(session,next ?? body,modern && !next);
          }
          const showDrive=!!auth||driveVisible(req);
          const cursor=query.get("cursor")??undefined;
          const kind=query.get("kind")??undefined;
          if(kind!==undefined&&(!modern||auth||!catalogKinds.includes(kind as CatalogKind)))throw new CatalogError(400,"Categoria inválida para esta consulta.");
          if(query.has("search")){
            const term=query.get("search")?.trim()??"",type=query.get("type")??"Todos";
            if(!modern||auth||kind!==undefined||term.length<1||term.length>120||!["Todos","Filme","Série","Anime","Canal"].includes(type))
              throw new CatalogError(400,"Pesquisa inválida.");
            const found=await store.search(session,term,type as SearchKind,cursor);
            if(found)return found;
          }
          if (modern) {
            const page=await store.page(session,cursor,showDrive,kind as CatalogKind|undefined);
            if(page)return page;
          } else if(cursor) throw new CatalogError(400,"Cursor exige o protocolo 2.");
          const {catalog}=await store.read(session);
          if(!showDrive)delete catalog.driveEdits;
          assertLegacyFits(catalog,catalogLegacyLimit);
          return catalog;
        });
        return res.json(result);
      }
      const collection = openCollection(uri);
      if (!next) {
        const stored = await collection.findOne({ _id }, { projection: { _id: 0 } });
        const catalog = stored ? readStoredCatalog(stored) : empty;
        if (catalog.driveEdits && !auth && !driveVisible(req)) delete catalog.driveEdits;
        return res.json(catalog);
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
      if(error instanceof CatalogError)return res.status(error.status).json({error:error.message});
      if(error instanceof MongoServerError && error.code===11000)return res.status(409).json({error:"O catálogo mudou em outra sessão. Atualize a lista antes de salvar novamente."});
      const diagnostic = connectionError(error);
      const kind = error instanceof MongoError ? error.name : "UnexpectedError";
      const code = error instanceof MongoError && typeof error.code === "number" ? error.code : undefined;
      console.warn("[catalog-shared]", { kind, code, diagnostic });
      return res.status(503).json({ error: auth ? diagnostic : "Catálogo compartilhado indisponível." });
    }
  };
}

function connect(uri:string){
  client ??= new MongoClient(uri, {
    serverSelectionTimeoutMS: 5_000,
    maxPoolSize: 5,
    ignoreUndefined:true,
  });
  return client;
}
export default createHandler(uri=>connect(uri).db("velyon_play").collection<SharedCatalog & {_id:string}>("shared_catalogs"),
  (uri,scope)=>new CatalogStore(connect(uri),connect(uri).db("velyon_play"),scope));
