import type {Db} from "mongodb";
import {accounts,access,drive,type Managed} from "./storage-drive.ts";

// Keep only small raster images, never arbitrary data URLs or executable SVG supplied by users.
export const MAX_FRAME_BYTES=350_000;
function raster(bytes:Buffer){
  if(bytes.length<16||bytes.length>MAX_FRAME_BYTES)return;
  if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff&&bytes.at(-2)===0xff&&bytes.at(-1)===0xd9)return "image/jpeg";
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return "image/png";
  if(bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP")return "image/webp";
}
export function frameData(value:unknown){
  if(typeof value!=="string"||value.length>MAX_FRAME_BYTES*4/3+128)return;
  const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match)return;
  const bytes=Buffer.from(match[2],"base64"),mime=raster(bytes);
  if(mime!==match[1])return;
  return {bytes,mime,data:`data:${mime};base64,${bytes.toString("base64")}`};
}
export const coverOrigin=()=>"https://"+(process.env.VERCEL_ENV==="production"?(process.env.VERCEL_PROJECT_PRODUCTION_URL||"velyon-play.vercel.app"):(process.env.VERCEL_URL||"velyon-play.vercel.app"));
export const coverUrl=(id:string)=>coverOrigin()+"/api/community?cover="+encodeURIComponent(id);
export const coverId=(url:string)=>{
  try{const u=new URL(url);return u.origin===coverOrigin()&&u.pathname==="/api/community"?u.searchParams.get("cover"):null}catch{return null}
};
export async function driveFrame(db:Db,managed:Managed,environment:string){
  try{
    const account=await accounts(db).findOne({_id:managed.account,environment});
    if(!account)return;
    const token=await access(account);
    const info=await drive(token,"files/"+encodeURIComponent(managed.file)+"?fields=thumbnailLink,trashed,ownedByMe");
    if(info.trashed||!info.ownedByMe||!info.thumbnailLink)return;
    const url=new URL(info.thumbnailLink);
    if(url.protocol!=="https:"||url.username||url.password||url.port||!(url.hostname==="drive.google.com"||url.hostname==="googleusercontent.com"||url.hostname.endsWith(".googleusercontent.com")))return;
    // The Drive thumbnail URL is temporary. Persist the image bytes rather than the URL.
    url.pathname=url.pathname.replace(/=s\d+(?:-[a-z0-9]+)*$/i,"=s1280");
    const r=await fetch(url,{headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(4500)});
    if(!r.ok||!r.body||Number(r.headers.get("content-length"))>MAX_FRAME_BYTES)return;
    const reader=r.body.getReader();let size=0;const chunks:Buffer[]=[];
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_FRAME_BYTES){await reader.cancel();return}chunks.push(Buffer.from(value))}}finally{reader.releaseLock()}
    const bytes=Buffer.concat(chunks),mime=raster(bytes);
    if(mime)return `data:${mime};base64,${bytes.toString("base64")}`;
  }catch{}
}
