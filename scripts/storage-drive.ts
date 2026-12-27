import {createCipheriv,createDecipheriv,createHash,randomBytes} from "node:crypto";
import type {Db} from "mongodb";
export const scope="https://www.googleapis.com/auth/drive.file";
export const environment=()=>process.env.VERCEL_ENV||"development";
export const redirect=()=> "https://"+(process.env.VERCEL_ENV==="production"?process.env.VERCEL_PROJECT_PRODUCTION_URL||"velyon-play.vercel.app":process.env.VERCEL_URL||"velyon-play.vercel.app")+"/api/storage";
export const configured=()=>!!(process.env.GOOGLE_DRIVE_CLIENT_ID?.trim()&&process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim()&&(process.env.VELYON_ACCOUNT_SESSION_SECRET?.length??0)>=32);
export class DriveError extends Error {
  status?:number;
  constructor(message:string,status?:number){super(message);this.status=status}
}
export type Account={_id:string;environment:string;email:string;secret:string;active:boolean;folder:string;used:number;limit:number;reserved?:number;last?:number;priority?:number};
export type Managed={account:string;file:string;email?:string;folders?:string[]};
export const accounts=(db:Db)=>db.collection<Account>("storage_accounts");

function key(){
  const value=process.env.VELYON_ACCOUNT_SESSION_SECRET;
  if(!value||value.length<32)throw new DriveError("Configure a chave de sessão.");
  return createHash("sha256").update("velyon/storage/v1:"+value).digest();
}
export function protect(data:string,id:string){
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);
  cipher.setAAD(Buffer.from(id));
  const body=Buffer.concat([cipher.update(data,"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString("base64url");
}
export function reveal(data:string,id:string){
  const bytes=Buffer.from(data,"base64url");
  const cipher=createDecipheriv("aes-256-gcm",key(),bytes.subarray(0,12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString();
}
export async function exchange(params:Record<string,string>){
  const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",redirect:"error",signal:AbortSignal.timeout(6000),
    body:new URLSearchParams({...params,client_id:process.env.GOOGLE_DRIVE_CLIENT_ID!,client_secret:process.env.GOOGLE_DRIVE_CLIENT_SECRET!})});
  if(!r.ok)throw new DriveError("Reconecte a conta do Google Drive.");
  const result=await r.json();
  if(!result.access_token)throw new DriveError("Autorização incompleta.");
  return result;
}
const tokens=new Map<string,{secret:string;until:number;token:string}>();
export function forgetAccess(id:string){tokens.delete(id)}
export async function access(account:Account){
  const cached=tokens.get(account._id);
  if(cached&&cached.secret===account.secret&&cached.until>Date.now())return cached.token;
  const data=await exchange({refresh_token:reveal(account.secret,account._id),grant_type:"refresh_token"});
  tokens.set(account._id,{secret:account.secret,until:Date.now()+Math.max(0,(Number(data.expires_in)||0)-90)*1000,token:data.access_token});
  return data.access_token as string;
}
export async function drive(token:string,path:string,body?:object){
  const r=await fetch("https://www.googleapis.com/drive/v3/"+path,{method:body?"POST":"GET",redirect:"error",
    signal:AbortSignal.timeout(6500),headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  if(!r.ok)throw new DriveError("O Drive não concluiu a operação. Confira a conta, o espaço e as permissões.",r.status);
  return r.json();
}
const folderMime="application/vnd.google-apps.folder";
const folderFields="id,name,mimeType,trashed,ownedByMe,parents,permissions(role)";
const queryLiteral=(value:string)=>"'"+value.replace(/\\/g,"\\\\").replace(/'/g,"\\'")+"'";
type FolderRef={_id:string;account:string;root:string;parent:string;name:string;folder:string};
const folderRefs=(db:Db)=>db.collection<FolderRef>("storage_folders");

function verifyFolder(info:any,parent?:string){
  if(info.trashed||!info.ownedByMe||info.mimeType!==folderMime||
      (parent&&!info.parents?.includes(parent))||!info.permissions?.length||info.permissions.some((p:any)=>p.role!=="owner"))
    throw new DriveError("A pasta de envios precisa estar privada, na localização correta e disponível. Avise o administrador.");
  return info;
}
async function getFolder(token:string,id:string){
  return drive(token,"files/"+encodeURIComponent(id)+"?fields="+folderFields);
}
export async function verifyUploadPath(token:string,root:string,folders:string[]=[]){
  const path=[root,...folders];
  const results=await Promise.all(path.map(id=>getFolder(token,id)));
  results.forEach((info,i)=>verifyFolder(info,i?path[i-1]:undefined));
  return path[path.length-1];
}
export async function prepareUploadFolders(db:Db,account:Account,token:string,names:string[]){
  await verifyUploadPath(token,account.folder);
  const folders:string[]=[];
  let parent=account.folder;
  for(const name of names){
    const _id=createHash("sha256").update(JSON.stringify([account._id,account.folder,parent,name.normalize("NFKC").toLowerCase()])).digest("hex");
    let ref=await folderRefs(db).findOne({_id});
    if(!ref){
      const q=[queryLiteral(parent)+" in parents","name = "+queryLiteral(name),"mimeType = "+queryLiteral(folderMime),"trashed = false"].join(" and ");
      const params=new URLSearchParams({q,fields:"files("+folderFields+"),nextPageToken",pageSize:"100"});
      let existing:any;
      for(let pageNo=0;pageNo<5;pageNo++){
        const page=await drive(token,"files?"+params);
        existing=(page.files||[]).sort((a:any,b:any)=>String(a.id).localeCompare(String(b.id)))[0];
        if(existing||!page.nextPageToken)break;
        if(pageNo===4)throw new DriveError("Não foi possível verificar todas as pastas existentes.");
        params.set("pageToken",page.nextPageToken);
      }
      if(existing)verifyFolder(existing,parent);
      const folder=existing?.id||(await drive(token,"files/generateIds?count=1&space=drive")).ids?.[0];
      if(!folder)throw new DriveError("Não foi possível reservar a pasta.");
      const candidate={_id,account:account._id,root:account.folder,parent,name:existing?.name||name,folder};
      try{
        ref=await folderRefs(db).findOneAndUpdate({_id},{$setOnInsert:candidate},{upsert:true,returnDocument:"after"});
      }catch(e:any){
        if(e.code!==11000)throw e;
        ref=await folderRefs(db).findOne({_id});
      }
    }
    if(!ref)throw new DriveError("Não foi possível reservar a pasta.");
    // A shared reservation plus a Drive-generated ID makes concurrent creates idempotent.
    let info;
    try{info=await getFolder(token,ref.folder)}catch(e){
      if(!(e instanceof DriveError)||e.status!==404)throw e;
      try{
        info=await drive(token,"files?fields="+folderFields,{id:ref.folder,name:ref.name,mimeType:folderMime,parents:[parent]});
      }catch(createError){
        if(!(createError instanceof DriveError)||createError.status!==409)throw createError;
        info=await getFolder(token,ref.folder);
      }
    }
    verifyFolder(info,parent);
    if(info.name!==ref.name)throw new DriveError("A pasta organizada foi renomeada. Avise o administrador.");
    parent=ref.folder;
    folders.push(parent);
  }
  return folders;
}
export async function about(token:string){
  const data=await drive(token,"about?fields=user(emailAddress,permissionId),storageQuota(usage,limit)");
  const used=Number(data.storageQuota?.usage),limit=Number(data.storageQuota?.limit??Number.MAX_SAFE_INTEGER);
  if(!Number.isFinite(used)||!Number.isFinite(limit)||!data.user?.permissionId)throw new DriveError("Cota do Drive indisponível.");
  return {used,limit,email:data.user.emailAddress||"Google Drive",_id:environment()+":"+data.user.permissionId};
}
const free=(a:Account)=>a.limit-a.used-(a.reserved||0);
const priority=(a:Account)=>Number.isSafeInteger(a.priority)&&a.priority!>=0?a.priority!:Number.MAX_SAFE_INTEGER;
export function orderAccounts<T extends Account>(list:T[]){
  return [...list].sort((a,b)=>priority(a)-priority(b)||free(b)-free(a)||(a.last||0)-(b.last||0)||a._id.localeCompare(b._id));
}
export function eligible(list:Account[],size:number){
  return orderAccounts(list.filter(a=>a.active&&free(a)>=size));
}
export function validateAccountOrder(ids:unknown,list:Account[]){
  if(!Array.isArray(ids)||ids.length!==list.length||ids.some(id=>typeof id!=="string")||new Set(ids).size!==ids.length||list.some(a=>!ids.includes(a._id)))
    throw new DriveError("A lista de contas mudou. Atualize o armazenamento e tente novamente.");
  return ids as string[];
}
export async function shareApproved(db:Db,managed:Managed){
  const account=await accounts(db).findOne({_id:managed.account,environment:environment()});
  if(!account)throw new DriveError("Reconecte o Drive de origem antes de aprovar.");
  const token=await access(account);
  const folder=await verifyUploadPath(token,account.folder,managed.folders);
  const path="files/"+encodeURIComponent(managed.file);
  const info=await drive(token,path+"?fields=trashed,ownedByMe,parents,permissions(type,role)");
  if(info.trashed||!info.ownedByMe||!info.parents?.includes(folder))throw new DriveError("Arquivo indisponível na pasta de envios.");
  if(!info.permissions?.some((p:any)=>p.type==="anyone"&&p.role==="reader"))
    await drive(token,path+"/permissions?fields=id",{type:"anyone",role:"reader",allowFileDiscovery:false});
}
