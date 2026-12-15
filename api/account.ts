import {createHash, randomBytes, timingSafeEqual} from "node:crypto";
import {MongoClient} from "mongodb";
import {accountOrigin, cookieName, readAccount, readCookie, secureCookie, signSession} from "../scripts/account-session.ts";
import {validateSyncData, type SyncSnapshot} from "../src/syncData.ts";

const callback = accountOrigin + "/api/account?action=callback";
const oauthCookie = "__Host-velyon-oauth";
const hash = (value: string) => createHash("sha256").update(value);
const empty = {"velyon-favorites":"[]","velyon-history":"[]"};
let client: MongoClient | undefined;

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Referrer-Policy","no-referrer");
  if (process.env.VERCEL_ENV !== "preview") return res.status(404).end();
  const id = process.env.VELYON_GOOGLE_CLIENT_ID;
  const secret = process.env.VELYON_GOOGLE_CLIENT_SECRET;
  const signing = process.env.VELYON_ACCOUNT_SESSION_SECRET;
  const available = !!(id && secret && signing && signing.length >= 32);
  const account = readAccount(req.headers.cookie);
  const action = req.query.action;
  function returnToApp(result: string) {
    res.setHeader("Location",accountOrigin + "/?conta=" + result);
    return res.status(303).end();
  }
  if (req.method === "GET" && !action) return res.json({available,account});
  if (req.method === "POST" && req.headers.origin !== accountOrigin) return res.status(403).end();
  if (action === "logout" && req.method === "POST") {
    res.setHeader("Set-Cookie",secureCookie(cookieName,"",0));
    return res.status(204).end();
  }
  if (!available) return res.status(503).json({error:"Login Google ainda não configurado nesta prévia."});
  if (action === "login" && req.method === "GET") {
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    res.setHeader("Set-Cookie",secureCookie(oauthCookie,state + "." + verifier,600));
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id:id!, redirect_uri:callback, response_type:"code", scope:"openid", state,
      code_challenge:hash(verifier).digest("base64url"), code_challenge_method:"S256",
    }).toString();
    res.setHeader("Location",url.href);
    return res.status(302).end();
  }
  if (action === "callback" && req.method === "GET") {
    const [expected, verifier] = (readCookie(req.headers.cookie,oauthCookie) || "").split(".");
    res.setHeader("Set-Cookie",secureCookie(oauthCookie,"",0));
    const {state,code} = req.query;
    if (typeof state !== "string" || !/^[\w-]{43}$/.test(state) || !/^[\w-]{43}$/.test(expected) ||
        !timingSafeEqual(Buffer.from(state),Buffer.from(expected)) || !/^[\w-]{43}$/.test(verifier || "") ||
        typeof code !== "string" || !code || code.length > 2048) return returnToApp("erro");
    try {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token",{
        method:"POST", signal:AbortSignal.timeout(6000),
        body:new URLSearchParams({client_id:id!,client_secret:secret!,code,code_verifier:verifier,
          grant_type:"authorization_code",redirect_uri:callback}),
      });
      const tokens = await tokenResponse.json();
      if (!tokenResponse.ok || typeof tokens.access_token !== "string") return returnToApp("erro");
      const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo",{
        headers:{Authorization:"Bearer " + tokens.access_token}, signal:AbortSignal.timeout(6000),
      });
      const user = await response.json();
      if (!response.ok || typeof user.sub !== "string" || !user.sub || user.sub.length > 255) return returnToApp("erro");
      const accountId = hash("google:" + user.sub).digest("hex");
      const ttl = 7*24*60*60;
      res.setHeader("Set-Cookie",[secureCookie(oauthCookie,"",0),
        secureCookie(cookieName,signSession(accountId,Date.now()+ttl*1000,signing!),ttl)]);
      return returnToApp("ok");
    } catch { return returnToApp("erro"); }
  }
  if (action !== "import" || req.method !== "POST") return res.status(405).end();
  if (!account) return res.status(401).json({error:"Entre na sua conta para importar."});
  const code = req.body?.code;
  if (typeof code !== "string" || !/^[\w-]{43}$/.test(code)) return res.status(400).json({error:"Código inválido."});
  const uri = process.env.VELYON_MONGODB_URI;
  if (!uri) return res.status(503).json({error:"MongoDB indisponível."});
  try {
    client ??= new MongoClient(uri,{serverSelectionTimeoutMS:5000,maxPoolSize:3});
    const profiles = client.db("velyon_play").collection<SyncSnapshot & {_id:string}>("preview_profile_sync");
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
