import {createCipheriv,createDecipheriv,createHash,randomBytes} from "node:crypto";
import type {Db} from "mongodb";
export const scope="https://www.googleapis.com/auth/drive.file";
export const environment=()=>process.env.VERCEL_ENV||"development";
export const redirect=()=> "https://"+(process.env.VERCEL_ENV==="production"?process.env.VERCEL_PROJECT_PRODUCTION_URL||"velyon-play.vercel.app":process.env.VERCEL_URL||"velyon-play.vercel.app")+"/api/storage";
export const configured=()=>!!(process.env.GOOGLE_DRIVE_CLIENT_ID?.trim()&&process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim()&&(process.env.VELYON_ACCOUNT_SESSION_SECRET?.length??0)>=32);
export class DriveError extends Error {}
export type Account={_id:string;environment:string;email:string;secret:string;active:boolean;folder:string;used:number;limit:number;reserved?:number;last?:number};
export type Managed={account:string;file:string;email?:string};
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
  if(!r.ok)throw new DriveError("O Drive não concluiu a operação. Confira a conta, o espaço e as permissões.");
  return r.json();
}
export async function about(token:string){
  const data=await drive(token,"about?fields=user(emailAddress,permissionId),storageQuota(usage,limit)");
  const used=Number(data.storageQuota?.usage),limit=Number(data.storageQuota?.limit??Number.MAX_SAFE_INTEGER);
  if(!Number.isFinite(used)||!Number.isFinite(limit)||!data.user?.permissionId)throw new DriveError("Cota do Drive indisponível.");
  return {used,limit,email:data.user.emailAddress||"Google Drive",_id:environment()+":"+data.user.permissionId};
}
export function eligible(list:Account[],size:number){
  const free=(a:Account)=>a.limit-a.used-(a.reserved||0);
  return list.filter(a=>a.active&&free(a)>=size).sort((a,b)=>free(b)-free(a)||(a.last||0)-(b.last||0));
}
export async function shareApproved(db:Db,managed:Managed){
  const account=await accounts(db).findOne({_id:managed.account,environment:environment()});
  if(!account)throw new DriveError("Reconecte o Drive de origem antes de aprovar.");
  const token=await access(account);
  const path="files/"+encodeURIComponent(managed.file);
  const info=await drive(token,path+"?fields=trashed,ownedByMe,parents,permissions(type,role)");
  if(info.trashed||!info.ownedByMe||!info.parents?.includes(account.folder))throw new DriveError("Arquivo indisponível na pasta de envios.");
  if(!info.permissions?.some((p:any)=>p.type==="anyone"&&p.role==="reader"))
    await drive(token,path+"/permissions?fields=id",{type:"anyone",role:"reader",allowFileDiscovery:false});
}
