import {randomUUID,randomBytes,createHash} from "node:crypto";
import {MongoClient,type Db} from "mongodb";
import {readAccount,readCookie,isAccountOrigin} from "../scripts/account-session.ts";
import {catalogAdminAuthorized} from "../scripts/catalog-admin-auth.ts";
import {accounts,access,about,drive,eligible,orderAccounts,validateAccountOrder,configured,exchange,environment,redirect,scope,protect,reveal,forgetAccess,prepareUploadFolders,verifyUploadPath,DriveError,type Account} from "../scripts/storage-drive.ts";
import {coverId,coverUrl,frameData} from "../scripts/community-artwork.ts";
import {validateDraft} from "./community.ts";
import {uploadFolders,uploadName} from "../src/communityCategory.ts";
import {dailyUploadFiles,dailyUploadBytes,maxUploadBytes,exceedsDailyUploadLimit} from "../src/communityBatch.ts";
import type {ImportDraft} from "../src/catalogImport.ts";

let client:MongoClient|undefined;
const cookie="__Host-velyon-storage";
const max=maxUploadBytes;
const day=86400000;
type Ticket={_id:string;owner:string;env:string;account:string;file:string;bytes:number;mime:string;created:number;expires:Date;draft:ImportDraft;sessionUrl?:string;folders?:string[];done?:boolean;coverFrame?:string};
const tickets=(db:Db)=>db.collection<Ticket>("storage_transfers");
const states=(db:Db)=>db.collection<{_id:string;expires:Date;binding:string}>("storage_oauth");
const digest=(value:string)=>createHash("sha256").update(value).digest("hex");
async function connect(db:Db,res:any){
  const state=randomBytes(32).toString("hex"),binding=randomBytes(32).toString("hex");
  await states(db).createIndex({expires:1},{expireAfterSeconds:0});
  await states(db).insertOne({_id:state,expires:new Date(Date.now()+600000),binding:digest(binding)});
  res.setHeader("Set-Cookie",cookie+"="+binding+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600");
  const params=new URLSearchParams({client_id:process.env.GOOGLE_DRIVE_CLIENT_ID!,redirect_uri:redirect(),response_type:"code",
    scope,access_type:"offline",prompt:"select_account consent",state});
  return res.json({url:"https://accounts.google.com/o/oauth2/v2/auth?"+params});
}
async function callback(db:Db,req:any,res:any){
  const {code,state}=req.query;
  const binding=readCookie(req.headers.cookie,cookie);
  if(!binding||typeof state!=="string"||typeof code!=="string"||
     !await states(db).findOneAndDelete({_id:state,binding:digest(binding),expires:{$gt:new Date()}}))
    throw new DriveError("Autorização cancelada ou expirada. Volte ao painel.");
  res.setHeader("Set-Cookie",cookie+"=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0");
  const auth=await exchange({code,grant_type:"authorization_code",redirect_uri:redirect()});
  if(!auth.refresh_token)throw new DriveError("Autorize o acesso permanente ao conectar a conta.");
  const {_id,...info}=await about(auth.access_token);
  const old=await accounts(db).findOne({_id});
  const folder=old?.folder||(await drive(auth.access_token,"files?fields=id",{name:"Velyon Comunidade",mimeType:"application/vnd.google-apps.folder"})).id;
  if(!folder)throw new DriveError("Não foi possível criar a pasta.");
  await accounts(db).updateOne({_id},{$set:{...info,folder,active:true,environment:environment(),secret:protect(auth.refresh_token,_id)}},{upsert:true});
  res.setHeader("Content-Type","text/html; charset=utf-8");
  return res.end('<!doctype html><html lang="pt-BR"><title>Velyon Play</title><body style="background:#10101b;color:white;font:18px system-ui;padding:10%">Conta conectada. Feche esta janela e atualize Armazenamento.<script>window.close()</script></body></html>');
}
async function refresh(db:Db,account:Account){
  const token=await access(account);
  const {used,limit,_id}=await about(token);
  if(_id!==account._id)throw new DriveError("Conta inválida.");
  await accounts(db).updateOne({_id},{$set:{used,limit}});
  return {...account,used,limit,token};
}
// Use the same account document as allocation/finalization to serialize disconnects.
async function removeAccount(db:Db,id:string){
  const env=environment();
  await client!.withSession(session=>session.withTransaction(async()=>{
    const filter={_id:id,environment:env};
    const account=await accounts(db).findOne(filter,{session});
    if(!account)return;
    if(await tickets(db).findOne({account:id,env,done:{$ne:true},expires:{$gt:new Date()}},{session}))
      throw new DriveError("Há envios em andamento nesta conta. Pause os envios e aguarde a conclusão ou expiração.");
    if(await db.collection("community_submissions").findOne({environment:env,"managed.account":id,status:"Pendente"},{session}))
      throw new DriveError("Há conteúdos aguardando aprovação nesta conta. Revise as contribuições antes de removê-la.");
    await accounts(db).deleteOne(filter,{session});
    await db.collection("storage_folders").deleteMany({account:id},{session});
  }));
  forgetAccess(id);
  return {ok:true};
}
async function allocate(db:Db,owner:string,size:number){
  const env=environment();
  const pool=await accounts(db).find({environment:env,active:true}).toArray();
  if(!pool.length)throw new DriveError("Nenhum Drive ativo. O administrador precisa conectar uma conta.");
  const checked=await Promise.all(pool.map(a=>refresh(db,a).catch(()=>null)));
  const candidates=checked.filter(a=>a!==null);
  if(!candidates.length)throw new DriveError("Nenhuma conta respondeu. Reconecte o Drive.");
  return client!.withSession(session=>session.withTransaction(async()=>{
    const now=Date.now();
    const usage=db.collection<{_id:string;count:number;bytes?:number;expires:Date}>("storage_limits");
    const daily=await usage.findOneAndUpdate({_id:env+":"+owner+":"+Math.floor(now/day)},
      {$inc:{count:1,bytes:size},$setOnInsert:{expires:new Date(now+2*day)}},{session,upsert:true,returnDocument:"after"});
    if(exceedsDailyUploadLimit(daily?.count||0,daily?.bytes||0))throw new DriveError("Limite diário de "+dailyUploadFiles+" vídeos ou "+dailyUploadBytes/1024**3+" GiB atingido.");
    const active=await tickets(db).find({env,done:{$ne:true},expires:{$gt:new Date()}},{session}).toArray();
    if(active.filter(t=>t.owner===owner).length>=3)throw new DriveError("Há três transferências pendentes. Retome ou aguarde a expiração.");
    const current=await accounts(db).find({environment:env,active:true,_id:{$in:candidates.map(c=>c._id)}},{session}).toArray();
    const [dest]=eligible(current.map(a=>({...a,reserved:active.reduce((n,t)=>n+(t.account===a._id?t.bytes:0),0)})),size);
    if(!dest)throw new DriveError("Não há espaço suficiente nos Drives disponíveis.");
    const id=randomUUID();
    await accounts(db).updateOne({_id:dest._id},{$set:{last:now},$inc:{allocations:1}},{session});
    await tickets(db).insertOne({_id:id,account:dest._id,env,owner,bytes:size,created:now,expires:new Date(now+day)} as Ticket,{session});
    return {id,dest,token:candidates.find(c=>c._id===dest._id)!.token};
  }));
}
async function start(db:Db,owner:string,b:any){
  const bytes=b.bytes;
  if(b.authorized!==true||!Number.isSafeInteger(bytes)||bytes<1||bytes>max||typeof b.name!=="string"||!/^.{1,230}\.(mp4|webm)$/i.test(b.name))
    throw new DriveError("Confirme os direitos e selecione MP4 ou WebM de até 5 GB.");
  const mime=/\.mp4$/i.test(b.name)?"video/mp4":"video/webm";
  const draft=validateDraft({...b.draft,url:"https://example.org/video.mp4"});
  if(coverId(draft.image))throw new DriveError("Informe uma capa externa ou envie um quadro do vídeo.");
  const coverFrame=frameData(b.frame)?.data;
  if(b.frame&&!coverFrame)throw new DriveError("Quadro da capa inválido.");
  await tickets(db).createIndex({expires:1},{expireAfterSeconds:0});
  await db.collection("storage_limits").createIndex({expires:1},{expireAfterSeconds:0});
  const {id,dest,token}=await allocate(db,owner,bytes);
  try{
    const folders=await prepareUploadFolders(db,dest,token,uploadFolders(draft));
    const folder=folders[folders.length-1];
    const file=(await drive(token,"files/generateIds?count=1&space=drive")).ids[0];
    const r=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size",{
      method:"POST",signal:AbortSignal.timeout(7000),redirect:"error",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Upload-Content-Type":mime,"X-Upload-Content-Length":String(bytes)},
      body:JSON.stringify({id:file,mimeType:mime,name:uploadName(draft,id,b.name),parents:[folder],appProperties:{transfer:id}})});
    const url=r.headers.get("location");
    if(!r.ok||!url||new URL(url).origin!=="https://www.googleapis.com")throw new DriveError("O Drive recusou o envio.");
    draft.url="https://drive.google.com/file/d/"+file+"/preview";
    if(!draft.image&&coverFrame)draft.image=coverUrl("upload-"+id);
    await tickets(db).updateOne({_id:id},{$set:{file,draft,mime,folders,coverFrame,sessionUrl:protect(url,id)}});
    return {id,url};
  }catch(e){await tickets(db).deleteOne({_id:id});throw e}
}
async function finish(db:Db,owner:string,id:string){
  const env=environment();
  const job=await tickets(db).findOne({_id:id,env,owner,expires:{$gt:new Date()}});
  if(!job?.file)throw new DriveError("Envio expirado ou inválido.");
  if(job.done)return {ok:true};
  const account=await accounts(db).findOne({_id:job.account,environment:env});
  if(!account)throw new DriveError("Conta indisponível.");
  const token=await access(account);
  const folder=await verifyUploadPath(token,account.folder,job.folders);
  const info=await drive(token,"files/"+job.file+"?fields=id,trashed,ownedByMe,size,mimeType,parents,appProperties");
  if(info.trashed||!info.ownedByMe||info.appProperties?.transfer!==id||!info.parents?.includes(folder)||
    info.mimeType!==job.mime||Number(info.size)!==job.bytes)throw new DriveError("O arquivo não corresponde ao envio.");
  const row={owner,environment:env,authorized:true,draft:job.draft,coverFrame:job.coverFrame,created:Date.now(),status:"Pendente",managed:{account:job.account,file:job.file,email:account.email,folders:job.folders}};
  return client!.withSession(session=>session.withTransaction(async()=>{
    const latest=await tickets(db).findOne({_id:id,env,owner,expires:{$gt:new Date()}},{session});
    if(!latest)throw new DriveError("Envio expirado ou inválido.");
    if(latest.done)return {ok:true};
    // A real write prevents a concurrent removal from orphaning a pending submission.
    const locked=await accounts(db).updateOne({_id:job.account,environment:env,folder:account.folder},
      {$inc:{completedTransfers:1}},{session});
    if(!locked.matchedCount)throw new DriveError("Conta indisponível.");
    await db.collection<{_id:string}&typeof row>("community_submissions").updateOne({_id:"upload-"+id},{$setOnInsert:row},{session,upsert:true});
    await tickets(db).updateOne({_id:id},{$set:{done:true},$unset:{sessionUrl:1}},{session});
    return {ok:true};
  }));
}
// Fallback for browsers that cannot send the cross-origin resumable PUT directly.
async function relay(db:Db,owner:string,id:string,offset:number,body:Buffer){
  const job=await tickets(db).findOne({_id:id,env:environment(),owner,done:{$ne:true},expires:{$gt:new Date()}});
  if(!job?.sessionUrl||!Number.isSafeInteger(offset)||offset<0||!Buffer.isBuffer(body)||body.length>2097152||
     offset+body.length>job.bytes)throw new DriveError("Trecho inválido ou envio expirado.");
  const account=await accounts(db).findOne({_id:job.account,environment:job.env});
  if(!account)throw new DriveError("Conta indisponível.");
  const token=await access(account);
  const uri=reveal(job.sessionUrl,id);
  const range=body.length?"bytes "+offset+"-"+(offset+body.length-1)+"/"+job.bytes:"bytes */"+job.bytes;
  const r=await fetch(uri,{method:"PUT",headers:{Authorization:"Bearer "+token,"Content-Range":range,"Content-Type":job.mime},
    body:new Uint8Array(body),redirect:"manual",signal:AbortSignal.timeout(18000)});
  if(r.ok)return {offset:job.bytes};
  if(r.status!==308)throw new DriveError("Não foi possível retomar o envio.");
  const last=r.headers.get("range")?.match(/-(\d+)$/);
  return {offset:last?Number(last[1])+1:0};
}
export default async function handler(req:any,res:any){
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Content-Type-Options","nosniff");
  const key=process.env.VELYON_CATALOG_ADMIN_KEY;
  const admin=!!key&&key.length>=32&&catalogAdminAuthorized(req.headers.authorization,key);
  const owner=readAccount(req.headers.cookie);
  const returning=req.method==="GET"&&typeof req.query?.state==="string";
  const ready=configured();
  if(!returning&&!admin&&!owner)return res.status(401).json({error:"Entre na sua conta."});
  if(!returning&&req.method==="GET"&&admin&&!ready)return res.json({configured:false,redirect:redirect(),accounts:[]});
  if(!returning&&req.method==="GET"&&!admin&&!ready)return res.json({enabled:false,reason:"configuration"});
  if(!ready||!process.env.VELYON_MONGODB_URI)return res.status(503).json({error:"O administrador ainda precisa configurar o armazenamento."});
  try{
    client??=new MongoClient(process.env.VELYON_MONGODB_URI.trim(),{maxPoolSize:4,serverSelectionTimeoutMS:5000,ignoreUndefined:true});
    const db=client.db("velyon_play");
    if(returning)return await callback(db,req,res);
    const environmentId=environment();
    if(req.method==="GET"){
      if(!admin){
        const enabled=!!await accounts(db).findOne({environment:environmentId,active:true});
        return res.json(enabled?{enabled}:{enabled,reason:"no-account"});
      }
      const list=await accounts(db).find({environment:environmentId}).toArray();
      const summaries=await Promise.all(list.map(async a=>{
        const current=await refresh(db,a).catch(()=>null);
        return {...(current||a),online:!!current};
      }));
      return res.json({configured:true,redirect:redirect(),accounts:orderAccounts(summaries).map(({_id,email,active,used,limit,online,priority})=>({id:_id,email,active,used,limit,online,priority}))});
    }
    if(req.method==="PUT"&&owner&&isAccountOrigin(req.headers.origin,req.headers.host)&&typeof req.query.id==="string"){
      const body=req.query.probe==="1"?Buffer.alloc(0):req.body;
      return res.json(await relay(db,owner,req.query.id,Number(req.query.offset),body));
    }
    if(req.method!=="POST")return res.status(405).end();
    const b=req.body;
    if(!b||JSON.stringify(b).length>500000)return res.status(400).end();
    if(admin&&b.action==="connect")return await connect(db,res);
    if(b.action==="remove"&&typeof b.id==="string"&&b.id.length<=200){
      if(!admin)return res.status(403).json({error:"Apenas administradores podem remover contas."});
      return res.json(await removeAccount(db,b.id));
    }
    if(b.action==="reorder"){
      if(!admin)return res.status(403).json({error:"Apenas administradores podem ordenar contas."});
      await client.withSession(session=>session.withTransaction(async()=>{
        const list=await accounts(db).find({environment:environmentId},{session}).toArray();
        const ids=validateAccountOrder(b.ids,list);
        for(const [priority,id] of ids.entries()){
          const saved=await accounts(db).updateOne({_id:id,environment:environmentId},{$set:{priority}},{session});
          if(!saved.matchedCount)throw new DriveError("A lista de contas mudou. Atualize o armazenamento.");
        }
      }));
      return res.json({ok:true});
    }
    if(admin&&b.action==="toggle"&&typeof b.id==="string"&&typeof b.active==="boolean"){
      await accounts(db).updateOne({_id:b.id,environment:environmentId},{$set:{active:b.active}});
      return res.json({ok:true});
    }
    if(!owner||!isAccountOrigin(req.headers.origin,req.headers.host))return res.status(403).json({error:"Sem permissão."});
    if(b.action==="start")return res.json(await start(db,owner,b));
    if(b.action==="finish"&&typeof b.id==="string")return res.json(await finish(db,owner,b.id));
    return res.status(400).end();
  }catch(e){
    if(e instanceof DriveError)return res.status(400).json({error:e.message});
    return res.status(503).json({error:"Não foi possível concluir a operação no Drive. Tente novamente."});
  }
}
