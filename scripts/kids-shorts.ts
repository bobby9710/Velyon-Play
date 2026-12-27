// The Kids feed is intentionally not a filtered version of the general Shorts feed.
// Public YouTube metadata is cached globally; no profile, history or reactions are used.
import type {Db} from "mongodb";
import {createHash} from "node:crypto";

import {topics,detectTopic,topicName,suggestedAges,type Topic} from "../src/kidsTopics.ts";
export type KidsCategory=Topic|"Automática"|"Aprender"|"Desafios"|"Diversão";
export const kidsCategories:KidsCategory[]=["Automática",...topics,"Aprender","Desafios","Diversão"];
export type KidsState="active"|"blocked"|"removed";
export type Source={challengeOnly?:boolean;automatic?:boolean;age?:number;id:string;shortsOnly?:boolean;category:KidsCategory;strict?:boolean;name?:string;state?:KidsState;restrictionOnly?:boolean};
export type KidsVideoRule={age?:number;id:string;state:KidsState;manual:boolean;category?:KidsCategory};
export type KidsPolicy={_id:string;revision:number;channels:Source[];videos:KidsVideoRule[]};
export const channelPattern=/^UC[-\w]{22}$/;
export const videoPattern=/^[-\w]{11}$/;
// Verified channel IDs; do not allow arbitrary channel names or search results.
export const kidsChannels:readonly Source[]=[
  {id:"UCKe6w0exI94U-RzqAyoY1VA",category:"Diversão",strict:true,name:"Maria Clara & JP"}, // Maria Clara & JP
  {id:"UCYKeu41LiJOIoyEkStWqCLw",category:"Aprender",name:"Smile and Learn - Português"}, // Smile and Learn - Português
  {id:"UCtXVrEFdvdS5Gof7XWYw-CA",category:"Aprender",name:"Quintal da Cultura"}, // Quintal da Cultura
  {id:"UCWLNF6wlHEAin0kukYW0uow",category:"Aprender",name:"Ticolicos"}, // Ticolicos
  {id:"UC0cGVh96osM7yqMu0ENSKKQ",category:"Música",name:"Mundo Bita"}, // Mundo Bita
  {id:"UCGs6qb1ohFhDzeHbYeJlsAA",category:"Música",name:"Palavra Cantada"}, // Palavra Cantada
  {id:"UCVfMph5JayaSAGKI7T3LZgQ",category:"Desafios",strict:true,name:"Quiz Kidz"}, // Quiz Kidz
  {id:"UCwKMS6FoBTj-L-7OChkJ6Wg",category:"Desafios",strict:true,name:"SpeedQuiz"}, // SpeedQuiz
];
export type KidsClip={ages?:number[];id:string;youtubeId:string;title:string;author:string;image:string;category:KidsCategory;channelId:string;duration:number;fromShorts?:boolean};
type Video={id?:string;snippet?:{title?:string;channelId?:string;channelTitle?:string;liveBroadcastContent?:string};contentDetails?:{duration?:string;contentRating?:{ytRating?:string};regionRestriction?:{allowed?:string[];blocked?:string[]}};status?:{madeForKids?:boolean;embeddable?:boolean;privacyStatus?:string;uploadStatus?:string}};
type Batch={_id:string;clips:KidsClip[];until:number;fingerprint:string};
const normalized=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const disallowed=/\b(terror|assust\w*|horror|medo|pesadelo|morte|matar|morreu|sangue|arma\w*|tiro\w*|briga\w*|violencia|machuc\w*|castigo|prank|pegadinha\w*|porn\w*|sexy|namor\w*|beijo\w*|aposta\w*|cassino|roleta|dinheiro|pix|sorteio|compr\w*|loja|promo\w*|publi\w*|unboxing|influencer|batalha|explos\w*|fogo|perigo\w*|[0-9]+\s*horas|hacker|zumbi\w*|skibidi|troll\w*)\b/;
const challenge=/\b(adivinh\w*|descubr\w*|quiz|charada\w*|enigma\w*|desafios? (?:de |da |do )?(?:memoria|cores|matematica|raciocinio|musica|letras|numeros|animais|perguntas)|memoria|qual e|quem e|qual voce prefere|o que voce prefere|escolha (?:o |a |seu |sua )?(?:presente|cor|animal|personagem)|ache|encontre|conte|quantos|quantas)\b/;
const positive=/\b(brinc\w*|dan[cç]\w*|musica\w*|cant\w*|historia\w*|amig\w*|familia\w*|desenh\w*|aprend\w*|alegr\w*|divers\w*|escola|animal\w*|presente\w*|jogo\w*|coreogra\w*|color\w*)\b/;
export function kidsDuration(raw?:string){
  const m=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(raw||"");
  return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0):0;
}
export function kidsClip(v:Video,sources:readonly Source[]=kidsChannels,explicit?:KidsCategory):KidsClip|undefined{
  const s=v.snippet,d=v.contentDetails,st=v.status;
  const channel=sources.find(c=>c.id===s?.channelId&&!c.restrictionOnly);
  const title=s?.title?.trim(),seconds=kidsDuration(d?.duration);
  if((!channel&&!explicit)||!s?.channelId||!channelPattern.test(s.channelId)||!v.id||!videoPattern.test(v.id)||!title||seconds<5||seconds>180||
    st?.madeForKids!==true||st.embeddable!==true||st.privacyStatus!=="public"||st.uploadStatus!=="processed"||
    s?.liveBroadcastContent!=="none"||d?.contentRating?.ytRating==="ytAgeRestricted"||
    d?.regionRestriction?.blocked?.includes("BR")||(d?.regionRestriction?.allowed&&!d.regionRestriction.allowed.includes("BR")))return;
  const text=normalized(title);
  if(disallowed.test(text))return;
  const isChallenge=challenge.test(text);
  if(channel?.strict&&((channel.category==="Desafios"||channel.category==="Desafios educativos"||channel.challengeOnly)?!isChallenge:!isChallenge&&!positive.test(text)))return;
  const fallback=topicName(channel?.category)||detectTopic(s.channelTitle||channel?.name||"")||"Curtas infantis";
  const fixed=topicName(explicit)||(!explicit&&topics.includes(channel?.category as Topic)&&channel?.automatic===false?fallback:undefined);
  const category=fixed||(isChallenge?"Desafios educativos":detectTopic(title))||fallback;
  return {id:"yt-"+v.id,youtubeId:v.id,title,author:s?.channelTitle||"YouTube",image:"https://i.ytimg.com/vi/"+v.id+"/hqdefault.jpg",category,ages:suggestedAges(title,s.channelTitle||channel?.name||"",category),channelId:s.channelId,duration:seconds};
}
export async function queryKidsYoutube(key:string,path:string,params:Record<string,string>,request:typeof fetch){
  const r=await request("https://www.googleapis.com/youtube/v3/"+path+"?"+new URLSearchParams({key,...params}),{signal:AbortSignal.timeout(5500)});
  if(!r.ok)throw Error("Catálogo infantil indisponível.");
  return r.json();
}
export async function fetchKidsShorts(key:string,request=fetch,sources:readonly Source[]=kidsChannels,manual:readonly KidsVideoRule[]=[]):Promise<KidsClip[]>{
  const allowed=new Set(sources.map(c=>c.id));
  const channels=allowed.size?await queryKidsYoutube(key,"channels",{part:"contentDetails",id:[...allowed].join(","),maxResults:"50"},request):{items:[]};
  // Uploads are opt-in. An unavailable Shorts list never widens the selection.
  const mixed=new Set(sources.filter(c=>c.shortsOnly===false).map(c=>c.id));
  const lists:{channelId:string;id:string;shorts:boolean}[]=[];
  for(const c of channels.items||[]){
    if(!allowed.has(c.id))continue;
    lists.push({channelId:c.id,id:"UUSH"+c.id.slice(2),shorts:true});
    const uploads=c.contentDetails?.relatedPlaylists?.uploads;
    if(mixed.has(c.id)&&typeof uploads==="string")lists.push({channelId:c.id,id:uploads,shorts:false});
  }
  const results=await Promise.allSettled(lists.map(({id})=>queryKidsYoutube(key,"playlistItems",{part:"contentDetails",playlistId:id,maxResults:"50"},request)));
  const manualMap=new Map(manual.filter(v=>v.manual&&v.category).map(v=>[v.id,v.category!]));
  const idsSet=new Set(manualMap.keys()),shorts=new Set<string>();
  results.forEach((result,i)=>{
    if(result.status!=="fulfilled")return;
    for(const item of result.value.items||[]){
      const id=item.contentDetails?.videoId;
      if(typeof id!=="string"||!videoPattern.test(id))continue;
      idsSet.add(id);
      if(lists[i].shorts)shorts.add(lists[i].channelId+":"+id);
    }
  });
  const ids=[...idsSet];
  const requests=[];
  for(let i=0;i<ids.length;i+=50)requests.push(queryKidsYoutube(key,"videos",{part:"snippet,contentDetails,status",id:ids.slice(i,i+50).join(",")},request));
  const videos=await Promise.allSettled(requests);
  // Do not replace a valid cache with a transient total failure.
  if(results.length&&results.every(r=>r.status==="rejected")&&!manualMap.size||videos.length&&videos.every(r=>r.status==="rejected"))throw Error("Catálogo infantil indisponível.");
  const groups=new Map<string,KidsClip[]>(),explicit:KidsClip[]=[];
  const priority=new Map<string,number>();
  for(const result of videos)if(result.status==="fulfilled")for(const video of result.value.items||[]){
    const category=manualMap.get(video.id);
    const clip=kidsClip(video,sources,category);
    if(!clip)continue;
    clip.fromShorts=shorts.has(clip.channelId+":"+clip.youtubeId);
    if(!category&&!clip.fromShorts&&!mixed.has(clip.channelId))continue;
    if(category){if(!explicit.some(v=>v.id===clip.id))explicit.push(clip);continue}
    const group=groups.get(clip.channelId)||[];
    if(group.some(v=>v.id===clip.id))continue;
    const tagged=/#(?:shorts|youtubeshorts)\b/i.test(clip.title+" "+(video.snippet?.description||""))||
      video.snippet?.tags?.some((tag:string)=>/^#?(shorts|youtubeshorts)$/i.test(tag));
    priority.set(clip.id,clip.fromShorts?0:tagged?1:2);
    group.push(clip);groups.set(clip.channelId,group);
  }
  const rank=(clip:KidsClip)=>priority.get(clip.id)??2;
  // Rank before truncation, then alternate channels within each tier.
  const ordered=sources.map(c=>(groups.get(c.id)||[]).sort((a,b)=>rank(a)-rank(b)).slice(0,24));
  const clips:KidsClip[]=[...explicit];
  for(const tier of [0,1,2]){
    const batches=ordered.map(group=>group.filter(c=>rank(c)===tier));
    for(let i=0;i<24;i++)for(const group of batches)if(group[i])clips.push(group[i]);
  }
  return clips;
}
export function defaultKidsPolicy(env:string):KidsPolicy{
  return {_id:env,revision:0,channels:kidsChannels.map(c=>({...c,state:"active"})),videos:[]};
}
export async function readKidsPolicy(db:Db,env:string){
  return await db.collection<KidsPolicy>("kids_shorts_policy").findOne({_id:env})||defaultKidsPolicy(env);
}
export function kidsClipState(clip:KidsClip,policy:KidsPolicy):KidsState{
  const source=policy.channels.find(c=>c.id===clip.channelId);
  const rule=policy.videos.find(v=>v.id===clip.youtubeId);
  if(source?.state==="removed"||rule?.state==="removed")return "removed";
  if(source?.state==="blocked"||rule?.state==="blocked")return "blocked";
  if(source?.shortsOnly!==false&&!rule?.manual&&!clip.fromShorts)return "removed";
  return source&&!source.restrictionOnly||rule?.manual?"active":"removed";
}
export function policyFingerprint(policy:KidsPolicy){
  // Blocks are applied to every response even while this candidate cache is warm.
  const sources=policy.channels.filter(c=>c.state!=="removed"&&!c.restrictionOnly).map(({id,category,strict,shortsOnly,automatic,challengeOnly})=>({id,category,strict,automatic,challengeOnly,shortsOnly:shortsOnly!==false}));
  const manual=policy.videos.filter(v=>v.manual&&v.state!=="removed").map(({id,category})=>({id,category}));
  return createHash("sha256").update(JSON.stringify(["kids-topics-v1",sources,manual])).digest("hex");
}
const inflight=new Map<string,Promise<KidsClip[]>>();
export async function kidsCandidates(db:Db,env:string,policy:KidsPolicy,request=fetch,force=false){
  const cache=db.collection<Batch>("shorts_feed");
  const _id=env+":kids:v2",fingerprint=policyFingerprint(policy),cached=await cache.findOne({_id});
  if(!force&&cached?.fingerprint===fingerprint&&cached.until>Date.now())return {clips:cached.clips,offline:false};
  const key=process.env.VELYON_YOUTUBE_API_KEY?.trim();
  if(!key)return {clips:[] as KidsClip[],offline:true};
  const inflightKey=_id+":"+fingerprint;
  let job=inflight.get(inflightKey);
  if(!job){
    const sources=policy.channels.filter(c=>c.state!=="removed"&&!c.restrictionOnly);
    const manual=policy.videos.filter(v=>v.manual&&v.state!=="removed");
    job=fetchKidsShorts(key,request,sources,manual).then(async clips=>{
      const value:Batch={_id,clips,until:Date.now()+(clips.length?6*3600000:15*60000),fingerprint};
      await cache.replaceOne({_id},value,{upsert:true});return clips;
    }).finally(()=>inflight.delete(inflightKey));
    inflight.set(inflightKey,job);
  }
  try{return {clips:await job,offline:false}}catch{return {clips:[] as KidsClip[],offline:true}}
}
export function editorialClip(c:KidsClip,policy:KidsPolicy){
  const rule=policy.videos.find(v=>v.id===c.youtubeId);
  const source=policy.channels.find(v=>v.id===c.channelId&&!v.restrictionOnly);
  const category=topicName(rule?.category)||topicName(c.category)||"Curtas infantis";
  const age=rule?.age??source?.age;
  return {...c,category,ages:age!==undefined?[age]:suggestedAges(c.title,c.author,category)};
}
export async function kidsShorts(db:Db,env:string,request=fetch){
  const policy=await readKidsPolicy(db,env);
  const result=await kidsCandidates(db,env,policy,request);
  const latest=await readKidsPolicy(db,env);
  // Apply the latest moderation decisions even if an admin acted during refresh.
  return {clips:result.clips.filter(c=>kidsClipState(c,latest)==="active").map(c=>editorialClip(c,latest)),offline:result.offline};
}
