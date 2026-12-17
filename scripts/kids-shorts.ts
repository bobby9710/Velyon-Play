// The Kids feed is intentionally not a filtered version of the general Shorts feed.
// Public YouTube metadata is cached globally; no profile, history or reactions are used.
import type {Db} from "mongodb";

export type KidsCategory="Aprender"|"Desafios"|"Diversão"|"Música";
type Source={id:string;category:KidsCategory;strict?:boolean};
// Verified channel IDs; do not allow arbitrary channel names or search results.
export const kidsChannels:readonly Source[]=[
  {id:"UCKe6w0exI94U-RzqAyoY1VA",category:"Diversão",strict:true}, // Maria Clara & JP
  {id:"UCYKeu41LiJOIoyEkStWqCLw",category:"Aprender"}, // Smile and Learn - Português
  {id:"UCtXVrEFdvdS5Gof7XWYw-CA",category:"Aprender"}, // Quintal da Cultura
  {id:"UCWLNF6wlHEAin0kukYW0uow",category:"Aprender"}, // Ticolicos
  {id:"UC0cGVh96osM7yqMu0ENSKKQ",category:"Música"}, // Mundo Bita
  {id:"UCGs6qb1ohFhDzeHbYeJlsAA",category:"Música"}, // Palavra Cantada
  {id:"UCVfMph5JayaSAGKI7T3LZgQ",category:"Desafios",strict:true}, // Quiz Kidz
  {id:"UCwKMS6FoBTj-L-7OChkJ6Wg",category:"Desafios",strict:true}, // SpeedQuiz
];
export type KidsClip={id:string;youtubeId:string;title:string;author:string;image:string;category:KidsCategory};
type Video={id?:string;snippet?:{title?:string;channelId?:string;channelTitle?:string;liveBroadcastContent?:string};contentDetails?:{duration?:string;contentRating?:{ytRating?:string};regionRestriction?:{allowed?:string[];blocked?:string[]}};status?:{madeForKids?:boolean;embeddable?:boolean;privacyStatus?:string;uploadStatus?:string}};
type Batch={_id:string;clips:KidsClip[];until:number};
const normalized=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const disallowed=/\b(terror|assust\w*|horror|medo|pesadelo|morte|matar|morreu|sangue|arma\w*|tiro\w*|briga\w*|violencia|machuc\w*|castigo|prank|pegadinha\w*|porn\w*|sexy|namor\w*|beijo\w*|aposta\w*|cassino|roleta|dinheiro|pix|sorteio|compr\w*|loja|promo\w*|publi\w*|unboxing|influencer|batalha|explos\w*|fogo|perigo\w*|[0-9]+\s*horas|hacker|zumbi\w*|skibidi|troll\w*)\b/;
const challenge=/\b(adivinh\w*|descubr\w*|quiz|charada\w*|enigma\w*|desafios? (?:de |da |do )?(?:memoria|cores|matematica|raciocinio|musica|letras|numeros|animais|perguntas)|memoria|qual e|quem e|qual voce prefere|o que voce prefere|escolha (?:o |a |seu |sua )?(?:presente|cor|animal|personagem)|ache|encontre|conte|quantos|quantas)\b/;
const positive=/\b(brinc\w*|dan[cç]\w*|musica\w*|cant\w*|historia\w*|amig\w*|familia\w*|desenh\w*|aprend\w*|alegr\w*|divers\w*|escola|animal\w*|presente\w*|jogo\w*|coreogra\w*|color\w*)\b/;
export function kidsDuration(raw?:string){
  const m=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(raw||"");
  return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0):0;
}
export function kidsClip(v:Video):KidsClip|undefined{
  const s=v.snippet,d=v.contentDetails,st=v.status;
  const channel=kidsChannels.find(c=>c.id===s?.channelId);
  const title=s?.title?.trim(),seconds=kidsDuration(d?.duration);
  if(!channel||!v.id||!/^[-\w]{11}$/.test(v.id)||!title||seconds<5||seconds>180||
    st?.madeForKids!==true||st.embeddable!==true||st.privacyStatus!=="public"||st.uploadStatus!=="processed"||
    s?.liveBroadcastContent!=="none"||d?.contentRating?.ytRating==="ytAgeRestricted"||
    d?.regionRestriction?.blocked?.includes("BR")||(d?.regionRestriction?.allowed&&!d.regionRestriction.allowed.includes("BR")))return;
  const text=normalized(title);
  if(disallowed.test(text))return;
  const isChallenge=challenge.test(text);
  if(channel.strict&&(channel.category==="Desafios"?!isChallenge:!isChallenge&&!positive.test(text)))return;
  return {id:"yt-"+v.id,youtubeId:v.id,title,author:s?.channelTitle||"YouTube",image:"https://i.ytimg.com/vi/"+v.id+"/hqdefault.jpg",category:isChallenge?"Desafios":channel.category};
}
async function query(key:string,path:string,params:Record<string,string>,request:typeof fetch){
  const r=await request("https://www.googleapis.com/youtube/v3/"+path+"?"+new URLSearchParams({key,...params}),{signal:AbortSignal.timeout(5500)});
  if(!r.ok)throw Error("Catálogo infantil indisponível.");
  return r.json();
}
export async function fetchKidsShorts(key:string,request=fetch):Promise<KidsClip[]>{
  const allowed=new Set(kidsChannels.map(c=>c.id));
  // Official uploads playlists avoid spending 100 quota units per search.
  const channels=await query(key,"channels",{part:"contentDetails",id:[...allowed].join(","),maxResults:"50"},request);
  const lists=(channels.items||[]).filter((c:any)=>allowed.has(c.id)&&typeof c.contentDetails?.relatedPlaylists?.uploads==="string").map((c:any)=>c.contentDetails.relatedPlaylists.uploads as string);
  const results=await Promise.allSettled(lists.map((id:string)=>query(key,"playlistItems",{part:"contentDetails",playlistId:id,maxResults:"50"},request)));
  const ids=[...new Set<string>(results.flatMap(result=>result.status==="fulfilled"?(result.value.items||[]).map((v:any)=>v.contentDetails?.videoId).filter((id:unknown)=>typeof id==="string"&&/^[-\w]{11}$/.test(id)):[]))];
  const requests=[];
  for(let i=0;i<ids.length;i+=50)requests.push(query(key,"videos",{part:"snippet,contentDetails,status",id:ids.slice(i,i+50).join(",")},request));
  const videos=await Promise.allSettled(requests);
  const groups=new Map<string,KidsClip[]>();
  for(const result of videos)if(result.status==="fulfilled")for(const video of result.value.items||[]){
    const clip=kidsClip(video);
    if(!clip)continue;
    const group=groups.get(video.snippet.channelId)||[];
    if(!group.some(v=>v.id===clip.id)&&group.length<24){group.push(clip);groups.set(video.snippet.channelId,group)}
  }
  // Interleave categories and channels instead of allowing one creator to dominate.
  const ordered=kidsChannels.map(c=>groups.get(c.id)||[]);
  const clips:KidsClip[]=[];
  for(let i=0;i<24;i++)for(const group of ordered)if(group[i])clips.push(group[i]);
  return clips;
}
const inflight=new Map<string,Promise<KidsClip[]>>();
export async function kidsShorts(db:Db,env:string,request=fetch){
  const cache=db.collection<Batch>("shorts_feed");
  const _id=env+":kids:v1",cached=await cache.findOne({_id});
  if(cached&&cached.until>Date.now())return {clips:cached.clips,offline:false};
  const key=process.env.VELYON_YOUTUBE_API_KEY?.trim();
  if(!key)return {clips:[],offline:true};
  let job=inflight.get(_id);
  if(!job){
    job=fetchKidsShorts(key,request).then(async clips=>{
      // No stale or general-feed fallback: re-check the age designation before renewing.
      const value:Batch={_id,clips,until:Date.now()+(clips.length?6*3600000:15*60000)};await cache.replaceOne({_id},value,{upsert:true});
      return clips;
    }).finally(()=>inflight.delete(_id));
    inflight.set(_id,job);
  }
  try{return {clips:await job,offline:false}}catch{return {clips:[],offline:true}}
}
