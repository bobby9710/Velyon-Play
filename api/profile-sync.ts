import { isAccountOrigin, readAccount } from "../scripts/account-session.ts";
import { createHash, randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";
import { catalogAdminAuthorized } from "../scripts/catalog-admin-auth.ts";
import { validateSyncData, type SyncSnapshot } from "../src/syncData.ts";

let client: MongoClient | undefined;

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  if (process.env.VERCEL_ENV !== "preview") return res.status(404).end();
  if (!["GET", "POST", "PUT"].includes(req.method)) return res.status(405).end();
  const auth = req.headers.authorization;
  const admin = process.env.VELYON_CATALOG_ADMIN_KEY;
  const account = !auth ? readAccount(req.headers.cookie) : null;
  if (account && req.method === "PUT" && !isAccountOrigin(req.headers.origin, req.headers.host)) return res.status(403).end();
  const creating = req.method === "POST";
  const code = typeof auth === "string" ? /^Bearer ([A-Za-z0-9_-]{43})$/.exec(auth)?.[1] : undefined;
  if (creating ? !admin || admin.length < 32 || !catalogAdminAuthorized(auth, admin) : !code && !account) {
    return res.status(401).json({error:"Credencial de sincronização inválida."});
  }
  let values = {};
  let revision = 0;
  if (req.method !== "GET") {
    try {
      const raw = req.body;
      const body = typeof raw === "string" && raw.length <= 140000 ? JSON.parse(raw) : raw;
      values = validateSyncData(body?.values);
      revision = body?.revision;
      if (!creating && (!Number.isSafeInteger(revision) || revision < 1)) throw new Error();
    } catch { return res.status(400).json({error:"Dados do perfil inválidos ou acima do limite."}); }
  }
  const uri = process.env.VELYON_MONGODB_URI?.trim();
  if (!uri) return res.status(503).json({error:"MongoDB indisponível nesta prévia."});
  try {
    client ??= new MongoClient(uri, {serverSelectionTimeoutMS:5000,maxPoolSize:3});
    const profiles = client.db("velyon_play").collection<SyncSnapshot & {_id:string}>("preview_profile_sync");
    const secret = creating ? randomBytes(32).toString("base64url") : code!;
    const _id = account ? "account:" + account : createHash("sha256").update(secret).digest("hex");
    if (creating) {
      await profiles.insertOne({_id, revision:1, values});
      return res.status(201).json({code:secret, revision:1, values});
    }
    if (req.method === "PUT") {
      const result = await profiles.updateOne({_id, revision}, {$set:{values},$inc:{revision:1}});
      if (result.matchedCount) return res.json({revision:revision+1, values});
    }
    let stored = await profiles.findOne({_id});
    if (!stored && account && req.method === "GET") {
      await profiles.updateOne({_id},{$setOnInsert:{revision:1,values:{"velyon-favorites":"[]","velyon-history":"[]"}}},{upsert:true});
      stored = await profiles.findOne({_id});
    }
    if (!stored) return res.status(404).json({error:"Código de pareamento não encontrado."});
    return res.status(req.method === "PUT" ? 409 : 200).json({revision:stored.revision,values:stored.values});
  } catch {
    return res.status(503).json({error:"Sincronização indisponível no momento."});
  }
}
