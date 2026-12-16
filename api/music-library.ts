import { MongoClient } from "mongodb";
import { readAccount,isAccountOrigin } from "../scripts/account-session.ts";

let client: MongoClient|undefined;
type Song={id:string;title:string;artist:string;image?:string;credit?:string;license?:string};
type Entry={song:Song;time:number;plays:number};
type Library={_id:string;revision:number;favorites:Song[];recent:Entry[]};

function validate(input:any) {
  if(!Array.isArray(input)||input.length>100) throw Error();
  return input.map(v=>{
    if(!["save","remove","play","import","history"].includes(v?.op) ||
       typeof v.id!=="string" || !/^[\w:.-]{1,300}$/.test(v.id) ||
       (v.id.startsWith("music-")&&!/^music-[\w-]{11}$/.test(v.id)) ||
       typeof v.title!=="string" || typeof v.artist!=="string") throw Error();
    const safe=(s:unknown,hosts?:RegExp)=>{
      if(typeof s!=="string"||s.length>1024)return;
      try{const u=new URL(s);if(u.protocol==="https:"&&(!hosts||hosts.test(u.hostname)))return u.href}catch{}
    };
    const details=/^(audius|jamendo):/.test(v.id)?{image:safe(v.image),credit:safe(v.credit,/(^|\.)(audius\.co|jamendo\.com)$/),license:safe(v.license,/(^|\.)creativecommons\.org$/)}:{};
    return {op:String(v.op),song:{...details,id:String(v.id),title:v.title.slice(0,240),artist:v.artist.slice(0,160)},
      time:Math.min(Date.now(),Number.isSafeInteger(v.time)?v.time:Date.now()),
      plays:Number.isSafeInteger(v.plays)?Math.max(1,Math.min(v.plays,100000)):1};
  });
}

export default async function handler(req:any,res:any) {
  res.setHeader("Cache-Control","private, no-store");
  const account=readAccount(req.headers.cookie);
  if(!account) return res.status(401).end();
  if(!["GET","POST"].includes(req.method))return res.status(405).end();
  const profile=req.query.profile;
  if(typeof profile!=="string" || !/^(default|[a-f0-9-]{36})$/.test(profile))return res.status(400).end();
  let ops:ReturnType<typeof validate>=[];
  if(req.method==="POST"){
    if(!isAccountOrigin(req.headers.origin,req.headers.host))return res.status(403).end();
    try {ops=validate(req.body?.changes)}catch{return res.status(400).end()}
  }
  const uri=process.env.VELYON_MONGODB_URI;
  if(!uri)return res.status(503).end();
  const _id=account+":"+profile;
  try {
    client??=new MongoClient(uri,{maxPoolSize:3,serverSelectionTimeoutMS:4000});
    const db=client.db("velyon_play").collection<Library>("music_libraries");
    for(let attempt=0;attempt<4;attempt++){
      const doc=await db.findOne({_id});
      let favorites=doc?.favorites??[],recent=doc?.recent??[];
      for(const {song,op,time,plays} of ops){
        if(op==="play"||op==="history"){
          const old=recent.find(r=>r.song.id===song.id);
          if(op==="history"&&old)continue;
          recent=[{song,time,plays:op==="history"?plays:(old?.plays??0)+1},...recent.filter(r=>r.song.id!==song.id)]
            .sort((a,b)=>b.time-a.time).slice(0,60);
        }else{
          if(op==="import"&&favorites.some(f=>f.id===song.id))continue;
          favorites=favorites.filter(f=>f.id!==song.id);
          if(op==="import")favorites.push(song);
          if(op==="save")favorites.unshift(song);
        }
      }
      if(favorites.length>3000)return res.status(413).end();
      if(ops.length){
        try{
          const result=await db.updateOne({_id,revision:doc?.revision??0},{$set:{favorites,recent},$inc:{revision:1}},{upsert:!doc});
          if(!result.matchedCount&&!result.upsertedCount)continue;
        }catch(e:any){if(e.code===11000)continue;throw e}
      }
      return res.json({favorites,recent});
    }
    return res.status(409).end();
  }catch{return res.status(503).end()}
}
