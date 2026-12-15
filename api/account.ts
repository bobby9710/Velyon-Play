import {createHash} from "node:crypto";
import {MongoClient} from "mongodb";
import {cookieName, isAccountOrigin, readAccount, secureCookie, signSession} from "../scripts/account-session.ts";
import {validateSyncData, type SyncSnapshot} from "../src/syncData.ts";

import {normalizeEmail, verifyPassword} from "../scripts/account-password.mjs";

const attemptWindow = 15 * 60 * 1000;
const hash = (value: string) => createHash("sha256").update(value);
const empty = {"velyon-favorites":"[]","velyon-history":"[]"};
let client: MongoClient | undefined;
const accountDatabase = (uri: string) => (client ??= new MongoClient(uri, {serverSelectionTimeoutMS:5000,maxPoolSize:3})).db("velyon_play");

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Referrer-Policy","no-referrer");
  if (process.env.VERCEL_ENV !== "preview") return res.status(404).end();
  const signing = process.env.VELYON_ACCOUNT_SESSION_SECRET;
  const uri = process.env.VELYON_MONGODB_URI?.trim();
  const available = !!(uri && signing && signing.length >= 32);
  const account = available ? readAccount(req.headers.cookie) : null;
  const action = req.query.action;
  if (req.method === "GET" && !action) return res.json({available, account});
  if (req.method === "POST" && !isAccountOrigin(req.headers.origin, req.headers.host)) return res.status(403).end();
  if (action === "logout" && req.method === "POST") {
    res.setHeader("Set-Cookie",secureCookie(cookieName,"",0));
    return res.status(204).end();
  }
  if (!available) return res.status(503).json({error:"Login indisponível nesta prévia."});
  if (action === "login" && req.method === "POST") {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!email || typeof password !== "string" || !password || password.length > 128) {
      return res.status(400).json({error:"Informe um e-mail e uma senha válidos."});
    }
    try {
      const db = accountDatabase(uri!);
      const attempts = db.collection<{_id: string; count: number; expiresAt: Date}>("preview_login_attempts");
      const window = Math.floor(Date.now() / attemptWindow);
      const ip = req.headers["x-forwarded-for"] || "unknown";
      const expiresAt = new Date((window + 1) * attemptWindow);
      for (const [scope, limit] of [["ip:" + ip, 30], ["email:" + email, 10]] as const) {
        const _id = hash(window + ":" + scope).digest("hex");
        const attempt = await attempts.findOneAndUpdate({_id}, {$inc:{count:1}, $setOnInsert:{expiresAt}},
          {upsert:true, returnDocument:"after"});
        if (!attempt || attempt.count > limit) {
          res.setHeader("Retry-After", Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000)));
          return res.status(429).json({error:"Muitas tentativas. Aguarde alguns minutos e tente novamente."});
        }
      }
      const user = await db.collection<{_id: string; accountId: string; salt: string; hash: string}>("preview_accounts")
        .findOne({_id:email});
      if (!await verifyPassword(password, user) || !user) {
        return res.status(401).json({error:"E-mail ou senha incorretos."});
      }
      const ttl = 7 * 24 * 60 * 60;
      res.setHeader("Set-Cookie", secureCookie(cookieName, signSession(user.accountId, Date.now() + ttl * 1000, signing!), ttl));
      return res.status(204).end();
    } catch {
      return res.status(503).json({error:"Não foi possível entrar agora. Tente novamente."});
    }
  }
  if (action !== "import" || req.method !== "POST") return res.status(405).end();
  if (!account) return res.status(401).json({error:"Entre na sua conta para importar."});
  const code = req.body?.code;
  if (typeof code !== "string" || !/^[\w-]{43}$/.test(code)) return res.status(400).json({error:"Código inválido."});
  try {
    const profiles = accountDatabase(uri!).collection<SyncSnapshot & {_id:string}>("preview_profile_sync");
    const paired = await profiles.findOne({_id:hash(code).digest("hex")});
    if (!paired) return res.status(404).json({error:"Pareamento não encontrado."});
    const _id = "account:" + account;
    const current = await profiles.findOne({_id});
    const values = validateSyncData({...empty,...paired.values,...current?.values,
      "velyon-favorites":JSON.stringify([...new Set([
        ...JSON.parse(current?.values["velyon-favorites"] || "[]"), ...JSON.parse(paired.values["velyon-favorites"] || "[]")])]),
      "velyon-history":JSON.stringify([...new Set([
        ...JSON.parse(current?.values["velyon-history"] || "[]"), ...JSON.parse(paired.values["velyon-history"] || "[]")])].slice(0,30)),
    });
    if (current) {
      const result = await profiles.updateOne({_id,revision:current.revision},{$set:{values},$inc:{revision:1}});
      if (!result.matchedCount) return res.status(409).json({error:"Os dados mudaram. Tente importar novamente."});
    } else {
      await profiles.insertOne({_id,revision:1,values});
    }
    return res.status(204).end();
  } catch { return res.status(503).json({error:"Não foi possível importar os dados agora."}); }
}
