import { readAccount } from '../../scripts/account-session.ts';
import { audiusSearch,audiusTrending } from '../../scripts/music/audius.ts';
import { jamendoSearch,jamendoNew,jamendoTrending,jamendoStream } from '../../scripts/music/jamendo.ts';
import type { Track } from '../../scripts/music/types.ts';

const cache=new Map<string,{until:number;tracks:Track[]}>();
async function cached(key:string,load:()=>Promise<Track[]>){
  const entry=cache.get(key);
  if(entry && entry.until>Date.now())return entry.tracks;
  const tracks=await load();
  if(cache.size>=200)cache.delete(cache.keys().next().value!);
  cache.set(key,{tracks,until:Date.now()+900000});
  return tracks;
}

export default async function handler(req:any,res:any){
  res.setHeader("Cache-Control","private, no-store");
  if(req.method!=="GET")return res.status(405).end();
  if(!readAccount(req.headers.cookie))return res.status(401).json({error:"Entre para consultar o catálogo livre."});
  const {kind,genre="Em alta",source="all",id}=req.query;
  const q=String(req.query.q||"").trim();
  if(kind==="stream"){
    if(!/^\d{1,16}$/.test(id))return res.status(400).end();
    try{
      const location=await jamendoStream(id);
      if(location){res.setHeader("Location",location);return res.status(302).end()}
    }catch{}
    return res.status(502).end();
  }
  if(!["trending","new","search"].includes(kind)||!["audius","jamendo","all"].includes(source)||
     typeof genre!=="string"||genre.length>40||q.length>90||(kind==="search"&&q.length<2))return res.status(400).end();
  if(kind!=="search"&&!["Em alta","Pop","Rock","Rap","Eletrônica"].includes(genre))return res.json([]);
  const jobs:Promise<Track[]>[]=[];
  const key=JSON.stringify([kind,genre,q]);
  if(source!=="jamendo"&&kind!=="new")jobs.push(cached("a"+key,()=>kind==="search"?audiusSearch(q):audiusTrending(genre)));
  if(source!=="audius"&&process.env.JAMENDO_CLIENT_ID?.trim())
    jobs.push(cached("j"+key,()=>kind==="search"?jamendoSearch(q):kind==="new"?jamendoNew(genre):jamendoTrending(genre)));
  if(!jobs.length&&source==="jamendo")return res.status(503).json({error:"Jamendo ainda não configurado."});
  const settled=await Promise.allSettled(jobs);
  const lists=settled.flatMap(result=>result.status==="fulfilled"?[result.value]:[]);
  if(jobs.length&&!lists.length)return res.status(502).json({error:"Catálogo independente indisponível no momento."});
  const curated=kind==="search"?lists:lists.map(list=>{
    const counts=new Map<string,number>();
    return list.filter(track=>{
      if(!track.thumbnail?.trim())return false;
      const name=track.artist.trim().toLowerCase();
      const n=counts.get(name)??0;
      counts.set(name,n+1);
      return n<2;
    }).slice(0,20);
  });
  const merged=[];
  for(let i=0;i<Math.max(0,...curated.map(l=>l.length));i++)for(const list of curated){
    const t=list[i];
    if(t){
      const {streamUrl,...publicTrack}=t;
      merged.push(publicTrack);
    }
  }
  return res.json(merged);
}
