import {createHash, randomBytes} from "node:crypto";
import {MongoClient, MongoServerError} from "mongodb";
import {accountEnabled, cookieName, isAccountOrigin, readAccount, secureCookie, signSession} from "../scripts/account-session.ts";
import {readProfileIdentity, type ProfileIdentity} from "../src/profileIdentity.ts";
import {gamesAccountAccept, isGameProgressKey, validateAccountValues, type AccountState} from "../src/accountStateData.ts";
import {validateSyncData, type SyncSnapshot} from "../src/syncData.ts";

import {normalizeEmail, passwordHash, verifyPassword} from "../scripts/account-password.mjs";

const attemptWindow = 15 * 60 * 1000;
const hash = (value: string) => createHash("sha256").update(value);
const empty = {"velyon-favorites":"[]","velyon-history":"[]"};
type Credentials = {_id: string; accountId: string; salt: string; hash: string; profile?: ProfileIdentity};
let client: MongoClient | undefined;
let attemptsIndex: Promise<string> | undefined;
const accountDatabase = (uri: string) => (client ??= new MongoClient(uri, {serverSelectionTimeoutMS:5000,maxPoolSize:3})).db("velyon_play");

async function allowAttempts(db:ReturnType<typeof accountDatabase>,res:any,limits:[string,number][],waitForIndex=false){
  const attempts=db.collection<{_id:string;count:number;expiresAt:Date}>("preview_login_attempts");
  attemptsIndex??=attempts.createIndex({expiresAt:1},{expireAfterSeconds:0}).catch(error=>{attemptsIndex=undefined;throw error});
  if(waitForIndex)await attemptsIndex;else void attemptsIndex.catch(()=>{});
  const window=Math.floor(Date.now()/attemptWindow);
  const expiresAt=new Date((window+1)*attemptWindow);
  for(const [scope,limit] of limits){
    const _id=hash(window+":"+scope).digest("hex");
    const attempt=await attempts.findOneAndUpdate({_id},{$inc:{count:1},$setOnInsert:{expiresAt}},{upsert:true,returnDocument:"after"});
    if(!attempt||attempt.count>limit){
      res.setHeader("Retry-After",Math.max(1,Math.ceil((expiresAt.getTime()-Date.now())/1000)));
      res.status(429).json({error:"Muitas tentativas. Aguarde alguns minutos e tente novamente."});
      return false;
    }
  }
  return true;
}

function issueSession(res:any,account:string,signing:string){
  const ttl=7*24*60*60;
  res.setHeader("Set-Cookie",secureCookie(cookieName,signSession(account,Date.now()+ttl*1000,signing),ttl));
}

async function loadAccountState(uri:string,account:string) {
  const states=accountDatabase(uri).collection<AccountState & {_id:string}>("account_profile_state_v1");
  let stored=await states.findOne({_id:account});
  if(!stored){
    try{await states.updateOne({_id:account},{$setOnInsert:{revision:1,values:{}}},{upsert:true});}
    catch(error){if(!(error instanceof MongoServerError&&error.code===11000))throw error;}
    stored=await states.findOne({_id:account});
  }
  if(!stored)throw new Error("Estado indisponível.");
  return {revision:stored.revision,values:stored.values};
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Referrer-Policy","no-referrer");
  if (!accountEnabled()) return res.status(404).end();
  const signing = process.env.VELYON_ACCOUNT_SESSION_SECRET;
  const uri = process.env.VELYON_MONGODB_URI?.trim();
  const available = !!(uri && signing && signing.length >= 32);
  const account = available ? readAccount(req.headers.cookie) : null;
  const action = req.query.action;
  // Legacy web bundles reject unknown account keys. Negotiate game progress using
  // Accept, which is already supported by the Android native API bridge.
  const supportsGames=req.headers.accept===gamesAccountAccept;
  const visibleState=(state:AccountState):AccountState=>supportsGames?state:{...state,values:Object.fromEntries(Object.entries(state.values).filter(([key])=>!isGameProgressKey(key)))};
  if (req.method === "GET" && !action) {
    if (!account) return res.json({available, account:null, profile:null});
    try {
      const user = await accountDatabase(uri!).collection<Credentials>("preview_accounts")
        .findOne({accountId:account}, {projection:{_id:1,profile:1}});
      return res.json({available, account:user ? account : null, profile:readProfileIdentity(user?.profile), ...(user&&{email:normalizeEmail(user._id),state:visibleState(await loadAccountState(uri!,account))})});
    } catch {
      return res.status(503).json({error:"Não foi possível carregar a conta agora."});
    }
  }
  if (req.method === "POST" && !isAccountOrigin(req.headers.origin, req.headers.host)) return res.status(403).end();
  if (action === "logout" && req.method === "POST") {
    res.setHeader("Set-Cookie",secureCookie(cookieName,"",0));
    return res.status(204).end();
  }
  if (!available) return res.status(503).json({error:"Login indisponível nesta prévia."});
  if(action==="state" && ["GET","POST"].includes(req.method)){
    if(!account)return res.status(401).json({error:"Entre na sua conta."});
    try{
      const db=accountDatabase(uri!);
      if(!await db.collection<Credentials>("preview_accounts").findOne({accountId:account},{projection:{_id:1}}))return res.status(401).end();
      if(req.method==="GET")return res.json(visibleState(await loadAccountState(uri!,account)));
      let values,revision;
      try{
        values=validateAccountValues(req.body?.values);
        revision=req.body?.revision;
        if(!Number.isSafeInteger(revision)||revision<1)throw new Error();
      }catch{return res.status(400).json({error:"Dados da conta inválidos."});}
      const states=db.collection<AccountState & {_id:string}>("account_profile_state_v1");
      if(!supportsGames){
        const current=await loadAccountState(uri!,account);
        if(current.revision!==revision)return res.status(409).json(visibleState(current));
        values={...Object.fromEntries(Object.entries(values).filter(([key])=>!isGameProgressKey(key))),...Object.fromEntries(Object.entries(current.values).filter(([key])=>isGameProgressKey(key)))};
      }
      const updated=await states.updateOne({_id:account,revision},{$set:{values},$inc:{revision:1}});
      if(updated.matchedCount)return res.json(visibleState({revision:revision+1,values}));
      return res.status(409).json(visibleState(await loadAccountState(uri!,account)));
    }catch{return res.status(503).json({error:"Não foi possível sincronizar a conta."});}
  }
  if (action === "profile" && req.method === "POST") {
    if (!account) return res.status(401).json({error:"Entre na sua conta para salvar o perfil."});
    const profile = readProfileIdentity(req.body?.profile);
    if (!profile) return res.status(400).json({error:"Escolha um nome e um avatar válidos."});
    try {
      const accounts = accountDatabase(uri!).collection<Credentials>("preview_accounts");
      const onlyIfMissing = req.body?.onlyIfMissing === true;
      const filter = onlyIfMissing ? {accountId:account, profile:{$exists:false}} : {accountId:account};
      const updated = await accounts.findOneAndUpdate(filter, {$set:{profile}},
        {returnDocument:"after", projection:{profile:1}});
      const user = updated ?? (onlyIfMissing ? await accounts.findOne({accountId:account}, {projection:{profile:1}}) : null);
      const saved = readProfileIdentity(user?.profile);
      if (!saved) return res.status(404).json({error:"Perfil da conta indisponível."});
      return res.json(saved);
    } catch {
      return res.status(503).json({error:"Não foi possível salvar o perfil agora. Tente novamente."});
    }
  }
  if(action==="password"&&req.method==="POST"){
    if(!account)return res.status(401).json({error:"Entre na sua conta para alterar a senha."});
    const {currentPassword,newPassword}=req.body??{};
    if(typeof currentPassword!=="string"||!currentPassword||currentPassword.length>128||
      typeof newPassword!=="string"||newPassword.length<15||newPassword.length>128)
      return res.status(400).json({error:"Informe a senha atual e uma nova senha de 15 a 128 caracteres."});
    if(currentPassword===newPassword)return res.status(400).json({error:"Escolha uma senha diferente da atual."});
    try{
      const db=accountDatabase(uri!);
      const ip=req.headers["x-forwarded-for"]||"unknown";
      if(!await allowAttempts(db,res,[["password:ip:"+ip,30],["password:account:"+account,5]]))return;
      const accounts=db.collection<Credentials>("preview_accounts");
      const user=await accounts.findOne({accountId:account});
      if(!await verifyPassword(currentPassword,user)||!user)
        return res.status(403).json({error:"Senha atual incorreta."});
      const salt=randomBytes(16).toString("hex");
      const nextHash=await passwordHash(newPassword,salt);
      const updated=await accounts.updateOne({accountId:account,salt:user.salt,hash:user.hash},{$set:{salt,hash:nextHash}});
      if(!updated.matchedCount)return res.status(409).json({error:"A senha foi alterada em outro dispositivo. Entre novamente e tente outra vez."});
      issueSession(res,account,signing!);
      return res.status(204).end();
    }catch{return res.status(503).json({error:"Não foi possível alterar a senha agora. Tente novamente."});}
  }
  const registering = action === "register";
  if ((action === "login" || registering) && req.method === "POST") {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!email || typeof password !== "string" || !password || password.length > 128) {
      return res.status(400).json({error:"Informe um e-mail e uma senha válidos."});
    }
    if (registering && password.length < 15) {
      return res.status(400).json({error:"Escolha uma senha de 15 a 128 caracteres."});
    }
    try {
      const db = accountDatabase(uri!);
      const ip=req.headers["x-forwarded-for"]||"unknown";
      const limits:[string,number][]=registering?[["register:ip:"+ip,5]]:[["ip:"+ip,30],["email:"+email,10]];
      if(!await allowAttempts(db,res,limits,registering))return;

      const accounts = db.collection<Credentials>("preview_accounts");
      let accountId: string;
      if (registering) {
        accountId = randomBytes(32).toString("hex");
        const salt = randomBytes(16).toString("hex");
        await accounts.insertOne({_id:email, accountId, salt, hash:await passwordHash(password, salt)});
      } else {
        const user = await accounts.findOne({_id:email});
        if (!await verifyPassword(password, user) || !user) {
          return res.status(401).json({error:"E-mail ou senha incorretos."});
        }
        accountId = user.accountId;
      }
      issueSession(res,accountId,signing!);
      return res.status(204).end();
    } catch (error) {
      if (registering && error instanceof MongoServerError && error.code === 11000) {
        return res.status(409).json({error:"Não foi possível criar a conta com este e-mail. Se já tem uma conta, entre com sua senha."});
      }
      return res.status(503).json({error:registering ? "Não foi possível criar a conta agora. Tente novamente." :
        "Não foi possível entrar agora. Tente novamente."});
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
