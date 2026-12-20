import {MongoClient} from "mongodb";
import {readAccount} from "./account-session.ts";
import {officialStation,videoIdPattern,type OfficialStation,type LiveResolution} from "../src/officialLive.ts";

const channelPattern=/^UC[A-Za-z0-9_-]{22}$/;
type CacheRow={_id:string;result?:LiveResolution;expires?:Date;leaseUntil?:Date;count?:number};
let client:MongoClient|undefined;
const now=()=>Date.now();
const unknown=():LiveResolution=>({state:"unknown",checkedAt:now()});
async function youtube(resource:string,params:Record<string,string>,key:string,request:typeof fetch){
 const url=new URL("https://www.googleapis.com/youtube/v3/"+resource);
 url.search=new URLSearchParams({key,...params}).toString();
 const r=await request(url,{signal:AbortSignal.timeout(6500),redirect:"error"});
 if(!r.ok)throw Error("YouTube indisponível");
 const data=await r.json();
 if(!Array.isArray(data.items))throw Error("Resposta inválida");
 return data.items;
}
export async function resolveOfficialLive(station:OfficialStation,key:string,request=fetch):Promise<LiveResolution>{
 let id=station.channelId;
 if(!id&&station.handle){
   const rows=await youtube("channels",{part:"id",forHandle:station.handle},key,request);
   id=rows[0]?.id;
 }
 if(!id||!channelPattern.test(id))return unknown();
 const rows=await youtube("search",{part:"snippet",channelId:id,type:"video",eventType:"live",videoEmbeddable:"true",videoSyndicated:"true",regionCode:"BR",maxResults:"5"},key,request);
 const ids=[...new Set(rows.filter((row:any)=>row.snippet?.channelId===id&&row.snippet?.liveBroadcastContent==="live"&&typeof row.id?.videoId==="string"&&videoIdPattern.test(row.id.videoId)).map((row:any)=>row.id.videoId as string))];
 if(!ids.length)return {state:"offline",checkedAt:now()};
 const videos=await youtube("videos",{part:"snippet,status,liveStreamingDetails,contentDetails",id:ids.join(",")},key,request);
 for(const video of videos){
   const restrictions=video.contentDetails?.regionRestriction;
   if(!ids.includes(video.id)||video.snippet?.channelId!==id||video.snippet?.liveBroadcastContent!=="live"||
      video.status?.privacyStatus!=="public"||video.status?.embeddable!==true||
      !video.liveStreamingDetails?.actualStartTime||video.liveStreamingDetails?.actualEndTime||
      restrictions?.blocked?.includes("BR")||(Array.isArray(restrictions?.allowed)&&!restrictions.allowed.includes("BR")))continue;
   return {state:"available",videoId:video.id,checkedAt:now()};
 }
 return {state:"offline",checkedAt:now()};
}
export default async function handler(req:any,res:any){
 res.setHeader("Cache-Control","private, no-store");
 if(req.method!=="GET")return res.status(405).end();
 if(!readAccount(req.headers.cookie))return res.status(401).json({error:"Entre na conta para consultar a transmissão oficial."});
 const station=officialStation(req.query?.station);
 if(!station||Object.keys(req.query??{}).some(k=>k!=="station"))return res.status(400).json({error:"Emissora inválida."});
 const key=process.env.VELYON_YOUTUBE_API_KEY?.trim(),uri=process.env.VELYON_MONGODB_URI;
 if(!key||!uri)return res.status(503).json(unknown());
 try {
   // Isolated technical cache, never reads/writes the catalog or account data.
   // Preview has its own collection and strict daily budget; no uncached fallback.
   const scope=process.env.VERCEL_ENV==="production"?"production":"preview";
   const cache=(client??=new MongoClient(uri,{serverSelectionTimeoutMS:2000,maxPoolSize:3})).db("velyon_play").collection<CacheRow>("live_discovery_cache_"+scope);
   const id="station:"+station.id,t=new Date();
   const current=await cache.findOne({_id:id});
   if(current?.result&&current.expires&&current.expires>t)return res.json(current.result);
   await cache.updateOne({_id:id},{$setOnInsert:{leaseUntil:new Date(0)}},{upsert:true});
   const lease=await cache.findOneAndUpdate({_id:id,$and:[{$or:[{expires:{$lte:t}},{expires:{$exists:false}}]},{$or:[{leaseUntil:{$lte:t}},{leaseUntil:{$exists:false}}]}]},{$set:{leaseUntil:new Date(now()+30000)}},{returnDocument:"after"});
   if(!lease)return res.json(unknown());
   let result:LiveResolution=unknown();
   try{
     // Limit total expensive search calls across serverless instances. No user IDs are stored.
     const budgetId="budget:"+new Date().toISOString().slice(0,10);
     await cache.updateOne({_id:budgetId},{$setOnInsert:{count:0}},{upsert:true});
     const budget=await cache.findOneAndUpdate({_id:budgetId,count:{$lt:scope==="preview"?16:32}},{$inc:{count:1}},{returnDocument:"after"});
     if(budget)result=await resolveOfficialLive(station,key);
   }catch{}finally{
     const ttl=result.state==="available"?5*60000:result.state==="offline"?60*60000:5*60000;
     await cache.updateOne({_id:id,leaseUntil:lease.leaseUntil},{$set:{result,expires:new Date(now()+ttl),leaseUntil:new Date(0)}});
   }
   return res.json(result);
 }catch{return res.status(503).json(unknown())}
}
