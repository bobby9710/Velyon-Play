import {readSubtitleTrailer} from "../src/subtitleTrailer.ts";
import type {Db} from "mongodb";
import {accounts,access,drive,type Managed} from "./storage-drive.ts";
import {readMp4Index,audioPatches,patchMp4Range,readTextSubtitleTracks} from "./mp4-playback.mjs";
import {Readable,Transform} from "node:stream";
import {pipeline} from "node:stream/promises";

const indexes=new Map<string,{until:number;value:Awaited<ReturnType<typeof readMp4Index>>}>();
// Preview-only until the real Drive range playback and browser tests pass.
// A submitted/pending/private ID is never sufficient to open the media endpoint.
export async function communityPlayback(db:Db,req:any,res:any,environment:string,file:string){
  if(environment!=="preview"||process.env.VELYON_MANAGED_PLAYBACK!=="1"||!/^[-\w]{10,150}$/.test(file))return res.status(404).end();
  if(!["GET","HEAD"].includes(req.method))return res.status(405).end();
  if(req.headers["sec-fetch-site"]==="cross-site")return res.status(403).end();
  const row=await db.collection<{environment:string;status:string;authorized:boolean;managed?:Managed;draft:{url:string}}>("community_submissions").findOne({
    environment,status:"Aprovado",authorized:true,"managed.file":file,"draft.url":"https://drive.google.com/file/d/"+file+"/preview"
  },{projection:{managed:1}});
  if(!row?.managed)return res.status(404).end();
  const account=await accounts(db).findOne({_id:row.managed.account,environment,active:true});
  if(!account)return res.status(404).end();
  const token=await access(account),path="files/"+encodeURIComponent(file);
  const info=await drive(token,path+"?fields=size,mimeType,trashed,ownedByMe,version");
  const size=Number(info.size);
  if(info.trashed||!info.ownedByMe||info.mimeType!=="video/mp4"||!Number.isSafeInteger(size)||size<8||size>5*1024**3)return res.status(404).end();
  const clientAbort=new AbortController();
  const close=()=>clientAbort.abort();
  res.once("close",close);
  const range=async(start:number,length:number)=>{
    const end=start+length-1;
    const upstream=await fetch("https://www.googleapis.com/drive/v3/"+path+"?alt=media",{redirect:"error",signal:AbortSignal.any([clientAbort.signal,AbortSignal.timeout(20000)]),headers:{Authorization:"Bearer "+token,Range:"bytes="+start+"-"+end}});
    if(upstream.status!==206||upstream.headers.get("content-range")!==`bytes ${start}-${end}/${size}`||!upstream.body){await upstream.body?.cancel();throw Error("Drive range mismatch");}
    return upstream;
  };
  let calls=0;
  const read=async(start:number,length:number)=>{
    if(++calls>100)throw Error("Subtitle index exceeds preview request budget");
    const r=await range(start,length);
    if(Number(r.headers.get("content-length"))!==length){await r.body?.cancel();throw Error("Drive range length mismatch");}
    return Buffer.from(await r.arrayBuffer());
  };
  try{
    const cacheKey=environment+":"+account._id+":"+file+":"+String(info.version)+":"+size;
    const cache=typeof info.version==="string"?indexes.get(cacheKey):undefined;
    const index=cache&&cache.until>Date.now()?cache.value:await readMp4Index(size,read);
    if(!cache||cache.until<=Date.now()){
      if(indexes.size>=2)indexes.delete(indexes.keys().next().value!);
      if(typeof info.version==="string")indexes.set(cacheKey,{until:Date.now()+120000,value:index});
    }
    res.setHeader("X-Content-Type-Options","nosniff");
    if(req.query.tracks==="1"){
      if(req.method!=="GET")return res.status(405).end();
      const audio=index.tracks.filter(t=>t.type==="soun").map(t=>({language:t.language}));
      const subtitles=await readSubtitleTrailer(size,read)??await readTextSubtitleTracks(index,size,read);
      return res.json({audio,subtitles});
    }
    const selected=String(req.query.audio??"0");
    if(!/^\d{1,2}$/.test(selected))return res.status(400).end();
    const audio=index.tracks.filter(t=>t.type==="soun");
    if(Number(selected)>=Math.max(1,audio.length))return res.status(400).end();
    const patches=audio.length?audioPatches(index,Number(selected)):[];
    const raw=req.headers.range;
    const match=typeof raw==="string"?/^bytes=(\d{0,12})-(\d{0,12})$/.exec(raw):null;
    if(raw&&(!match||!match[1]&&!match[2])){res.setHeader("Content-Range","bytes */"+size);return res.status(416).end();}
    const start=match?(match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))):0;
    const end=match&&match[1]&&match[2]?Math.min(Number(match[2]),size-1):size-1;
    if(start>=size||end<start){res.setHeader("Content-Range","bytes */"+size);return res.status(416).end();}
    // Use a bounded partial response for browser range requests; never spool the movie in RAM.
    const last=match?Math.min(end,start+4*1024**2-1):end;
    res.setHeader("Content-Type","video/mp4");res.setHeader("Accept-Ranges","bytes");res.setHeader("Content-Length",last-start+1);
    if(match){res.statusCode=206;res.setHeader("Content-Range",`bytes ${start}-${last}/${size}`);}
    if(req.method==="HEAD")return res.end();
    const upstream=await range(start,last-start+1);
    let offset=start;
    await pipeline(Readable.fromWeb(upstream.body as any),new Transform({transform(chunk,_encoding,callback){const result=patchMp4Range(chunk,offset,patches);offset+=chunk.length;callback(null,result);}}),res);
  }catch{
    if(res.headersSent)res.destroy();
    else{res.removeHeader("Content-Length");res.removeHeader("Content-Range");res.status(503).end();}
  }finally{res.off("close",close);}
}
