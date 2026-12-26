import channelLogos from "../scripts/channel-logos.ts";
import youtubeLive from "../scripts/youtube-live.ts";
import { readAccount } from "../scripts/account-session.ts";
import { createHash } from "node:crypto";
import { MongoClient } from "mongodb";

type Track = { id:string; title:string; artist:string };
type Cache = {_id:string; expires:Date; tracks:Track[]};
let client:MongoClient | undefined;
let ttl:Promise<string> | undefined;
const pending = new Map<string,Promise<Track[]>>();
const collections = new Map([
  ["sertanejo músicas brasil","sertanejo brasileiro sofrência modão clipe oficial"],
  ["pagode músicas brasil","pagode brasileiro samba roda de pagode oficial"],
  ["funk músicas brasil","funk brasileiro baile funk brasil videoclipe oficial"],
  ["gospel músicas brasil","gospel brasileiro louvor adoração música oficial"],
  ["lançamento musical brasil","lançamento música brasileira clipe oficial Brasil"],
]);
const limits = new Map<string,number>();

export async function lookup(q:string, key:string, request = fetch, fresh=false) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + (q ? "search" : "videos"));
  url.search = new URLSearchParams({
    key, part:q ? "snippet" : "snippet,status", regionCode:"BR", videoCategoryId:"10", maxResults:"50",
    ...(q ? {q,...(fresh?{order:"date",publishedAfter:new Date(Date.now()-30*86400000).toISOString()}:{}),type:"video",videoEmbeddable:"true",videoSyndicated:"true",safeSearch:"moderate",relevanceLanguage:"pt"} :
      {chart:"mostPopular"})
  }).toString();
  const response = await request(url,{signal:AbortSignal.timeout(8500)});
  if (!response.ok) throw new Error("youtube");
  const tracks:Track[] = [];
  for (const v of (await response.json()).items ?? []) {
    const id = q ? v.id?.videoId : v.id;
    if (typeof id !== "string" || !/^[\w-]{11}$/.test(id) || v.status?.embeddable === false || !v.snippet?.title) continue;
    tracks.push({id,title:v.snippet.title,artist:v.snippet.channelTitle || "YouTube"});
  }
  return tracks;
}

export default async function handler(req:any,res:any) {
  if(req.query.channelLogos==="1")return channelLogos(req,res);
  if(req.query.live==="1")return youtubeLive(req,res);
  res.setHeader("Cache-Control","private, no-store");
  if(req.method !== "GET") return res.status(405).end();
  const account = readAccount(req.headers.cookie);
  if(!account) return res.status(401).json({error:"Entre na conta para pesquisar no YouTube."});
  const key = process.env.VELYON_YOUTUBE_API_KEY?.trim();
  if(!key) return res.status(503).json({error:"A integração com o YouTube ainda não está configurada."});
  const q = String(req.query.q ?? "").trim().replace(/\s+/g," ").toLowerCase();
  const fresh=req.query.fresh==="1" && !!q;
  if(q.length > 90 || (q && q.length < 2)) return res.status(400).end();
  const collection = fresh === (q==="lançamento musical brasil") ? collections.get(q) : undefined;
  const term=collection??q;
  const id = createHash("sha256").update("BR:music:"+fresh+":"+term).digest("hex");
  try {
    const uri = process.env.VELYON_MONGODB_URI;
    const db = uri ? (client ??= new MongoClient(uri,{serverSelectionTimeoutMS:2200,maxPoolSize:3})).db("velyon_play") : null;
    const cache = db?.collection<Cache>("music_cache");
    if(cache) ttl ??= cache.createIndex({expires:1},{expireAfterSeconds:0}).catch(()=>"");
    const hit = await cache?.findOne({_id:id,expires:{$gt:new Date()}}).catch(()=>null);
    if(hit) return res.json({tracks:hit.tracks});
    let job = pending.get(id);
    if(!job) {
      const now = Date.now();
      for(const [a,until] of limits) if(until<=now) limits.delete(a);
      if(q && !collection && limits.has(account+fresh)) return res.status(429).json({error:"Aguarde um instante e tente novamente."});
      if(q && !collection) limits.set(account+fresh,now+700);
      job = lookup(term,key,fetch,fresh).then(async tracks=>{
        if(collection){
          const seen=new Set<string>();
          const channels=new Map<string,number>();
          tracks=tracks.filter(t=>{
            const title=t.title.toLowerCase().replace(/\s+/g," ").trim();
            if(seen.has(title)||/\b(reaction|react|tutorial|karaok[eê]|nightcore|slowed|sped up|shorts|reels|remix)\b/i.test(title))return false;
            const n=channels.get(t.artist)??0;
            if(n>=3)return false;
            channels.set(t.artist,n+1);
            seen.add(title);
            return true;
          }).slice(0,20);
        }
        const expires = new Date(Date.now()+(collection?8*3600000:q?3600000:900000));
        await cache?.replaceOne({_id:id},{tracks,expires},{upsert:true}).catch(()=>{});
        return tracks;
      }).finally(()=>pending.delete(id));
      pending.set(id,job);
    }
    return res.json({tracks:await job});
  } catch {
    return res.status(503).json({error:"YouTube indisponível no momento. Tente novamente mais tarde."});
  }
}
