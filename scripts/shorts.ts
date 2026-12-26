import {randomUUID} from "node:crypto";
import type {Db} from "mongodb";
import {manageKidsShorts} from "./kids-shorts-admin.ts";
import {kidsShorts} from "./kids-shorts.ts";
type Clip={id:string;youtubeId:string;title:string;author:string;image:string};
type Batch={_id:string;clips:Clip[];next?:string;until:number};
type Reaction={_id:string;owner:string;clip:string;liked?:boolean;saved?:boolean;updated:number};
type Comment={_id:string;env:string;owner:string;clip:string;name:string;text:string;created:number};
const pending=new Map<string,Promise<Batch>>();
export async function searchShorts(key:string,pageToken="",request=fetch){
  const params=new URLSearchParams({key,part:"snippet",q:"#shorts Brasil",type:"video",videoDuration:"short",
    regionCode:"BR",safeSearch:"strict",relevanceLanguage:"pt",videoEmbeddable:"true",videoSyndicated:"true",maxResults:"40"});
  if(pageToken)params.set("pageToken",pageToken);
  const response=await request("https://www.googleapis.com/youtube/v3/search?"+params,{signal:AbortSignal.timeout(7000)});
  if(!response.ok)throw Error();
  const data=await response.json();
  const clips:Clip[]=[];
  for(const item of data.items??[]){
    const id=item.id?.videoId,s=item.snippet;
    if(!/^[\w-]{11}$/.test(id||"")||!s?.title||s.liveBroadcastContent==="live")continue;
    clips.push({id:"yt-"+id,youtubeId:id,title:s.title.replace(/&amp;/g,"&").replace(/&#39;/g,"'").replace(/&quot;/g,'"'),
      image:"https://i.ytimg.com/vi/"+id+"/hqdefault.jpg",author:s.channelTitle||"YouTube"});
  }
  return {clips,next:data.nextPageToken as string|undefined};
}
async function batch(db:Db,env:string,page:number){
  const cache=db.collection<Batch>("shorts_feed");
  const _id=env+":"+page;
  const cached=await cache.findOne({_id});
  if(cached&&cached.until>Date.now())return cached;
  const key=process.env.VELYON_YOUTUBE_API_KEY?.trim();
  if(!key)return null;
  const previous=page?await cache.findOne({_id:env+":"+(page-1),until:{$gt:Date.now()}}):null;
  if(page&&!previous?.next)return null;
  let job=pending.get(_id);
  if(!job){
    job=searchShorts(key,previous?.next).then(async result=>{
      const value={_id,...result,until:previous?.until??Date.now()+6*3600000};
      await cache.replaceOne({_id},value,{upsert:true});
      return value;
    }).finally(()=>pending.delete(_id));
    pending.set(_id,job);
  }
  return job.catch(()=>cached&&cached.until>Date.now()-86400000?cached:null);
}
export function recommend(clips:Clip[],liked:Set<string>){
  const authors=new Set(clips.filter(c=>liked.has(c.id)).map(c=>c.author));
  return [...clips].sort((a,b)=>Number(authors.has(b.author))-Number(authors.has(a.author)));
}
export async function shorts(db:Db,req:any,res:any,account:string,env:string,admin:boolean){
  if(req.query.kids==="1"){
    if(req.query.manage==="1")return manageKidsShorts(db,req,res,env,admin);
    if(req.method!=="GET"||req.query.clip||req.query.moderate)return res.status(403).end();
    return res.json({...await kidsShorts(db,env),more:false,extra:[],savedIds:[]});
  }
  const profile=req.query.profile;
  if(typeof profile!=="string"||!/^(default|[a-f0-9-]{36})$/.test(profile))return res.status(400).end();
  const owner=[env,account,profile].join(":");
  const reactions=db.collection<Reaction>("shorts_reactions");
  const comments=db.collection<Comment>("shorts_comments");
  if(admin&&req.query.moderate==="1"){
    if(req.method==="POST"){
      const id=req.body?.id;
      if(req.body?.action!=="delete"||typeof id!=="string")return res.status(400).end();
      await comments.deleteOne({_id:id,env});
    }
    const list=await comments.find({env}).sort({created:-1}).limit(80).toArray();
    return res.json({list:list.map(c=>({id:c._id,clip:c.clip,name:c.name,text:c.text}))});
  }
  const clip=req.query.clip;
  if(req.method==="GET"&&!clip){
    const page=Number(req.query.page||0);
    if(!Number.isInteger(page)||page<0||page>9)return res.status(400).end();
    const [feed,saved,liked]=await Promise.all([batch(db,env,page),page?[]:reactions.find({owner,saved:true}).sort({updated:-1}).limit(500).toArray(),
      reactions.find({owner,liked:true}).sort({updated:-1}).limit(250).toArray()]);
    const savedIds=saved.map(r=>r.clip);
    const ids=savedIds.filter(id=>id.startsWith("yt-")).map(id=>id.slice(3));
    const extra:Clip[]=[];
    const key=process.env.VELYON_YOUTUBE_API_KEY;
    if(key&&ids.length){
      const missing=ids.filter(id=>!feed?.clips.some(c=>c.youtubeId===id));
      for(let i=0;i<missing.length;i+=50){
        try{
          const url=new URL("https://www.googleapis.com/youtube/v3/videos");
          url.search=new URLSearchParams({key,part:"snippet,status",id:missing.slice(i,i+50).join(",")}).toString();
          const r=await fetch(url,{signal:AbortSignal.timeout(3500)});
          if(r.ok)for(const v of (await r.json()).items||[])if(v.status?.embeddable&&v.snippet)extra.push({id:"yt-"+v.id,youtubeId:v.id,title:v.snippet.title,author:v.snippet.channelTitle,image:"https://i.ytimg.com/vi/"+v.id+"/hqdefault.jpg"});
        }catch{break}
      }
    }
    return res.json({clips:recommend(feed?.clips||[],new Set([...savedIds,...liked.map(r=>r.clip)])),more:!!feed?.next&&page<9,savedIds,extra,offline:!feed});
  }
  if(typeof clip!=="string"||!/^(yt-[\w-]{11}|shared-[\w-]{1,128})$/.test(clip))return res.status(400).end();
  const _id=owner+":"+clip;
  if(req.method==="POST"){
    const b=req.body;
    if(!b||JSON.stringify(b).length>4000)return res.status(400).end();
    if((b.action==="liked"||b.action==="saved")&&typeof b.value==="boolean"){
      await reactions.updateOne({_id},{$set:{owner,clip,[b.action]:b.value,updated:Date.now()}},{upsert:true});
    }else if(b.action==="comment"&&typeof b.text==="string"&&b.text.trim()&&b.text.length<=400){
      const limit=await db.collection<{_id:string;count:number;expiresAt:Date}>("community_limits").findOneAndUpdate(
        {_id:env+":"+account+":shorts:"+Math.floor(Date.now()/3600000)},{$inc:{count:1},$setOnInsert:{expiresAt:new Date(Date.now()+7200000)}},{upsert:true,returnDocument:"after"});
      if((limit?.count||0)>30)return res.status(429).json({error:"Limite de comentários atingido. Tente mais tarde."});
      const name=typeof b.name==="string"?b.name.trim().slice(0,32):"";
      await comments.insertOne({_id:randomUUID(),owner,env,clip,name:name||"Perfil Velyon",text:b.text.trim(),created:Date.now()});
    }else if(b.action==="delete"&&typeof b.id==="string"){
      await comments.deleteOne({_id:b.id,env,clip,...(admin?{}:{owner})});
    }else return res.status(400).end();
  }
  const [mine,likes,list,count]=await Promise.all([reactions.findOne({_id}),reactions.countDocuments({clip,liked:true,owner:{$regex:"^"+env+":"}}),
    comments.find({env,clip}).sort({created:-1}).limit(80).toArray(),comments.countDocuments({env,clip})]);
  return res.json({liked:!!mine?.liked,saved:!!mine?.saved,likes,count,comments:list.map(c=>({id:c._id,name:c.name,text:c.text,created:c.created,mine:c.owner===owner}))});
}
