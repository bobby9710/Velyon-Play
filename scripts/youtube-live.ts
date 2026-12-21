import {MongoClient} from "mongodb";
import {createHmac} from "node:crypto";
import {readAccount} from "./account-session.ts";
import {selectedStation,type LiveResult,type SelectedStation} from "../src/selectedLive.ts";

type Cache={_id:string;channelId?:string;channelTitle?:string;logo?:string;channelUntil?:number;videoIds?:string[];searchUntil?:number;hadLive?:boolean};
type Budget={_id:string;searches:number;requests:number;expires:Date};
let client:MongoClient|undefined;
let budgetTTL:Promise<string>|undefined;
const videoId=(v:unknown):v is string=>typeof v==="string"&&/^[\w-]{11}$/.test(v);
const channelId=(v:unknown):v is string=>typeof v==="string"&&/^UC[\w-]{22}$/.test(v);
const thumb=(v:unknown)=>typeof v==="string"&&/^https:\/\/(?:i\.ytimg\.com|yt3\.ggpht\.com|yt3\.googleusercontent\.com)\//.test(v)?v:undefined;
export function validLive(v:any,channel:string,kids:boolean,now=Date.now(),audioLanguage?:SelectedStation["audioLanguage"]){
 const live=v?.liveStreamingDetails, status=v?.status, region=v?.contentDetails?.regionRestriction;
 return videoId(v?.id)&&v.snippet?.channelId===channel&&v.snippet?.liveBroadcastContent==="live"&&
  (!audioLanguage||String(v.snippet?.defaultAudioLanguage??"").toLowerCase()===audioLanguage.toLowerCase())&&
  status?.privacyStatus==="public"&&status.embeddable===true&&Number.isFinite(Date.parse(live?.actualStartTime))&&Date.parse(live.actualStartTime)<=now&&!live.actualEndTime&&
  (!region?.allowed||region.allowed.includes("BR"))&&!region?.blocked?.includes("BR")&&
  (!kids||(status.madeForKids===true&&v.contentDetails?.contentRating?.ytRating!=="ytAgeRestricted"));
}
export async function ytRequest(path:string,params:Record<string,string>,key:string,request=fetch){
 const url=new URL("https://www.googleapis.com/youtube/v3/"+path);
 url.search=new URLSearchParams({...params,key}).toString();
 const r=await request(url,{signal:AbortSignal.timeout(7500)});
 if(!r.ok)throw new Error(r.status===403||r.status===429?"limited":"unavailable");
 return (await r.json()).items??[];
}
export async function resolveCurrent(station:SelectedStation,kids:boolean,cache:any,budget:any,key:string,request=fetch,now=Date.now(),branding=false):Promise<LiveResult>{
 if(kids&&!station.kids)return {state:"offline"};
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now));
 const quotaId="youtube:"+day;
 await budget.updateOne({_id:quotaId},{$setOnInsert:{searches:0,requests:0,expires:new Date(now+3*86400000)}},{upsert:true});
 async function call(path:string,params:Record<string,string>){
  const search=path==="search";
  const reserved=await budget.findOneAndUpdate({_id:quotaId,requests:{$lt:4000},...(search?{searches:{$lt:45}}:{})},{$inc:{requests:1,...(search?{searches:1}:{})}},{returnDocument:"after"});
  if(!reserved)throw new Error("limited");
  return ytRequest(path,params,key,request);
 }
 const cacheId=station.id+(kids?":kids":":general");
 let entry:Cache=(await cache.findOne({_id:cacheId}))??{_id:cacheId};
 if(!entry.channelUntil||entry.channelUntil<=now||!channelId(entry.channelId)||(channelId(station.handle)&&entry.channelId!==station.handle)){
  const found=await call("channels",{part:"snippet",...(station.handle.startsWith("@")?{forHandle:station.handle}:{id:station.handle})});
  const c=found[0];
  if(!channelId(c?.id)||(channelId(station.handle)&&c.id!==station.handle))return {state:"unavailable",message:"Canal não localizado no YouTube."};
  entry={_id:cacheId,channelId:c.id,channelTitle:c.snippet?.title,logo:thumb(c.snippet?.thumbnails?.high?.url)??thumb(c.snippet?.thumbnails?.medium?.url)??thumb(c.snippet?.thumbnails?.default?.url),channelUntil:now+86400000};
  const {_id,...metadata}=entry;
  await cache.updateOne({_id},{$set:metadata},{upsert:true});
 }
 const info={channelTitle:entry.channelTitle,logo:entry.logo};
 if(branding)return {state:"offline",...info};
 const inspect=async(ids:string[])=>ids.length? (await call("videos",{part:"snippet,status,liveStreamingDetails,contentDetails",id:ids.join(",")})).find((v:any)=>validLive(v,entry.channelId!,kids,now,station.audioLanguage)):undefined;
 const result=(v:any):LiveResult=>({state:"live",...info,videoId:v.id,title:v.snippet.title,image:thumb(v.snippet.thumbnails?.high?.url??v.snippet.thumbnails?.medium?.url)});
 // Revalidate cached IDs on every request. Never trust search results or replay a past stream.
 const ids=(entry.videoIds??[]).filter(videoId);
 const existing=await inspect(ids);
 if(existing)return result(existing);
 if(!entry.hadLive&&entry.searchUntil&&entry.searchUntil>now)return {state:"offline",...info};
 const found=await call("search",{part:"snippet",channelId:entry.channelId!,eventType:"live",type:"video",videoEmbeddable:"true",regionCode:"BR",maxResults:"10"});
 const candidates=[...new Set<string>(found.map((v:any)=>v.id?.videoId).filter(videoId))];
 const active=await inspect(candidates);
 await cache.updateOne({_id:entry._id},{$set:{videoIds:candidates,hadLive:!!active,searchUntil:now+60*60000}});
 return active?result(active):{state:"offline",...info};
}
export default async function handler(req:any,res:any){
 res.setHeader("Cache-Control","private, no-store");
 if(req.method!=="GET")return res.status(405).end();
 const account=readAccount(req.headers.cookie);
 const previewAnonymous=!account&&process.env.VERCEL_ENV==="preview";
 if(!account&&!previewAnonymous)return res.status(401).json({state:"unavailable",message:"Entre na conta para verificar a transmissão."});
 const station=selectedStation(req.query.id),kids=req.query.kids==="1";
 if(!station||kids&&!station.kids)return res.status(404).json({state:"offline"});
 const key=process.env.VELYON_YOUTUBE_API_KEY?.trim(),uri=process.env.VELYON_MONGODB_URI;
 if(!key||!uri)return res.status(503).json({state:"unavailable",message:"Verificação do YouTube não configurada neste ambiente."});
 try{
  const db=(client??=new MongoClient(uri,{serverSelectionTimeoutMS:2500,maxPoolSize:3})).db("velyon_play");
  const cache=db.collection<Cache>("youtube_live_resolution_v1"),budget=db.collection<Budget>("youtube_live_budget_v1");
  budgetTTL??=budget.createIndex({expires:1},{expireAfterSeconds:0}).catch(()=>"");
  // Preview can run with local profiles; expose only fixed, public channel metadata.
  // Bound anonymous requests independently and never store the raw network address.
  if(previewAnonymous){
   const now=Date.now(),window=Math.floor(now/600000),branding=req.query.mode==="branding";
   const ip=String(req.headers["x-vercel-forwarded-for"]??"unknown").split(",")[0].trim().slice(0,128);
   const hash=createHmac("sha256",key).update(ip+":"+window).digest("hex");
   const _id="preview:"+window+":"+hash+":"+(branding?"brand":"live");
   await budget.updateOne({_id},{$setOnInsert:{searches:0,requests:0,expires:new Date(now+86400000)}},{upsert:true});
   const permitted=await budget.findOneAndUpdate({_id,requests:{$lt:branding?80:40}},{$inc:{requests:1}},{returnDocument:"after"});
   if(!permitted)return res.status(429).json({state:"limited",message:"Aguarde alguns minutos antes de verificar mais canais."});
  }
  const result=await resolveCurrent(station,kids,cache,budget,key,fetch,Date.now(),req.query.mode==="branding");
  return res.json(result);
 }catch(e){return res.status(503).json({state:(e as Error).message==="limited"?"limited":"unavailable",message:(e as Error).message==="limited"?"Limite temporário de consultas do YouTube. Tente mais tarde.":"Não foi possível confirmar a live agora."});}
}
