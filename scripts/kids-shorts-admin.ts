import type {Db} from "mongodb";
import {detectTopic,topicName} from "../src/kidsTopics.ts";
import {editorialClip,channelPattern,videoPattern,kidsCategories,kidsClip,kidsClipState,readKidsPolicy,kidsCandidates,queryKidsYoutube,type KidsCategory,type KidsState,type KidsPolicy} from "./kids-shorts.ts";

class AdminError extends Error {status:number;constructor(message:string,status=400){super(message);this.status=status}}
const validCategory=(value:unknown):value is KidsCategory=>kidsCategories.includes(value as KidsCategory);
const validState=(value:unknown):value is KidsState=>["active","blocked","removed"].includes(value as string);
const hostAllowed=(host:string)=>["youtube.com","www.youtube.com","m.youtube.com","youtu.be"].includes(host);
function link(input:unknown){
  if(typeof input!=="string"||input.length>600||!input.trim())throw new AdminError("Informe o link ou ID do YouTube.");
  return input.trim();
}
export function channelInput(input:unknown):Record<string,string>{
  const value=link(input);
  if(channelPattern.test(value))return {id:value};
  let handle=value;
  if(!value.startsWith("@")){
    try{
      const url=new URL(value.startsWith("https://")?value:"https://"+value);
      if(url.protocol!=="https:"||!hostAllowed(url.hostname)||url.username||url.password)throw Error();
      const [first,second]=url.pathname.split("/").filter(Boolean);
      if(first==="channel"&&channelPattern.test(second||""))return {id:second};
      if(first==="user"&&second&&/^[\w.-]{1,100}$/.test(second))return {forUsername:second};
      handle=decodeURIComponent(first||"");
    }catch{throw new AdminError("Use o ID UC…, o @canal ou o link oficial do canal.")}
  }
  if(/^@[^\s/?#@]{1,100}$/u.test(handle))return {forHandle:handle};
  throw new AdminError("Use o ID UC…, o @canal ou o link oficial do canal.");
}
export function videoInput(input:unknown):string{
  const value=link(input);
  if(videoPattern.test(value))return value;
  try{
    const url=new URL(value.startsWith("https://")?value:"https://"+value);
    if(url.protocol!=="https:"||!hostAllowed(url.hostname)||url.username||url.password)throw Error();
    const [first,second]=url.pathname.split("/").filter(Boolean);
    const id=url.hostname==="youtu.be"?first:first==="watch"?url.searchParams.get("v"):["shorts","embed"].includes(first)?second:null;
    if(id&&videoPattern.test(id))return id;
  }catch{}
  throw new AdminError("Use o link de um vídeo/Short do YouTube ou seu ID.");
}
function youtubeKey(){
  const key=process.env.VELYON_YOUTUBE_API_KEY?.trim();
  if(!key)throw new AdminError("A API do YouTube não está configurada.",503);
  return key;
}
async function verifyChannel(input:unknown,category:KidsCategory,request:typeof fetch){
  const params=channelInput(input);
  const data=await queryKidsYoutube(youtubeKey(),"channels",{part:"snippet",...params,maxResults:"1"},request);
  const c=data.items?.[0];
  if(!c||!channelPattern.test(c.id)||typeof c.snippet?.title!=="string")throw new AdminError("Canal não encontrado.");
  return {id:c.id,name:c.snippet.title.slice(0,150),category,automatic:category==="Automática",challengeOnly:category==="Desafios"||category==="Desafios educativos",strict:category==="Desafios"||category==="Desafios educativos"||category==="Diversão",restrictionOnly:false,state:"active" as const};
}
async function verifyVideo(input:unknown,category:KidsCategory,policy:KidsPolicy,request:typeof fetch){
  const id=videoInput(input);
  const data=await queryKidsYoutube(youtubeKey(),"videos",{part:"snippet,contentDetails,status",id},request);
  const clip=kidsClip(data.items?.[0]||{},policy.channels,category);
  if(!clip)throw new AdminError("Vídeo não elegível: deve ser público, infantil (Made for Kids), incorporável, entre 5 s e 3 min e respeitar os filtros de segurança.");
  const source=policy.channels.find(c=>c.id===clip.channelId);
  if(source?.state==="blocked"||source?.state==="removed")throw new AdminError("O canal está bloqueado ou removido. Desbloqueie o canal primeiro.");
  return {id,manual:true,category,state:"active" as const};
}
async function adminView(db:Db,env:string,request:typeof fetch,force=false){
  const policy=await readKidsPolicy(db,env);
  const result=await kidsCandidates(db,env,policy,request,force);
  const latest=await readKidsPolicy(db,env);
  const seen=new Set(result.clips.map(c=>c.youtubeId));
  const clips=result.clips.map(c=>({...editorialClip(c,latest),override:latest.videos.find(v=>v.id===c.youtubeId)?.category,age:latest.videos.find(v=>v.id===c.youtubeId)?.age,state:kidsClipState(c,latest),manual:!!latest.videos.find(v=>v.id===c.youtubeId)?.manual,individualState:latest.videos.find(v=>v.id===c.youtubeId)?.state||"active",channelState:latest.channels.find(ch=>ch.id===c.channelId)?.state||"active",eligible:true}));
  const absent=latest.videos.filter(v=>!seen.has(v.id)).map(v=>({id:"yt-"+v.id,youtubeId:v.id,title:v.id,author:"",channelId:"",image:"",duration:0,category:v.category,state:v.state,individualState:v.state,channelState:"active",manual:v.manual,eligible:false}));
  return {revision:latest.revision,channels:latest.channels.map(c=>({...c,detected:detectTopic(c.name||"")||topicName(c.category)||"Curtas infantis"})),clips:[...clips,...absent],offline:result.offline};
}
export async function manageKidsShorts(db:Db,req:any,res:any,env:string,admin:boolean,request=fetch){
  if(!admin)return res.status(403).json({error:"Apenas administradores podem gerenciar Shorts Kids."});
  if(req.method==="GET")return res.json(await adminView(db,env,request));
  if(req.method!=="POST")return res.status(405).end();
  try{
    const body=req.body;
    if(!body||JSON.stringify(body).length>2500)throw new AdminError("Solicitação inválida.");
    if(body.action==="refresh")return res.json(await adminView(db,env,request,true));
    const policy=await readKidsPolicy(db,env);
    if(body.revision!==policy.revision)throw new AdminError("O catálogo foi alterado. Atualize e tente novamente.",409);
    const next:KidsPolicy={...policy,revision:policy.revision+1,channels:policy.channels.map(c=>({...c})),videos:policy.videos.map(v=>({...v}))};
    if(body.action==="classify"){
      if(!validCategory(body.category)||!Number.isInteger(body.age)||body.age< -1||body.age>3||typeof body.id!=="string")throw new AdminError("Classificação inválida.");
      const age=body.age===-1?undefined:body.age;
      if(body.kind==="channel"){
        const channel=next.channels.find(c=>c.id===body.id&&!c.restrictionOnly);
        if(!channel)throw new AdminError("Canal não encontrado.");
        channel.challengeOnly??=channel.category==="Desafios";
        if(age===undefined)delete channel.age;
        channel.automatic=body.category==="Automática";
        channel.category=body.category;
        if(age!==undefined)channel.age=age;
      }else if(body.kind==="video"&&videoPattern.test(body.id)){
        let rule=next.videos.find(v=>v.id===body.id);
        if(!rule){
          if(next.videos.length>=500)throw new AdminError("Limite de decisões individuais.");
          rule={id:body.id,manual:false,state:"active"};next.videos.push(rule);
        }
        rule.category=body.category;if(age===undefined)delete rule.age;else rule.age=age;
      }else throw new AdminError("Conteúdo inválido.");
    }else if(body.action==="addChannel"){
      if(!validCategory(body.category))throw new AdminError("Selecione uma categoria.");
      if(body.shortsOnly!==undefined&&typeof body.shortsOnly!=="boolean")throw new AdminError("Modo de importação inválido.");
      const source={...await verifyChannel(body.input,body.category,request),shortsOnly:body.shortsOnly!==false};
      const previous=next.channels.find(c=>c.id===source.id);
      if(previous)Object.assign(previous,source);else{
        if(next.channels.length>=30)throw new AdminError("Limite de 30 canais cadastrados.");
        next.channels.push(source);
      }
    }else if(body.action==="channelMode"){
      if(typeof body.shortsOnly!=="boolean")throw new AdminError("Modo de importação inválido.");
      const source=next.channels.find(c=>c.id===body.id&&!c.restrictionOnly&&c.state!=="removed");
      if(!source)throw new AdminError("Canal não cadastrado.");
      source.shortsOnly=body.shortsOnly;
    }else if(body.action==="channelState"){
      if(!validState(body.state)||typeof body.id!=="string"||!channelPattern.test(body.id))throw new AdminError("Canal inválido.");
      const source=next.channels.find(c=>c.id===body.id);
      if(!source){
        // A standalone approved video may belong to a channel outside the imported list.
        // Blocking the whole channel adds a restriction only, never imports it implicitly.
        if(body.state==="active")throw new AdminError("Cadastre o canal antes de ativá-lo.");
        if(next.channels.length>=30)throw new AdminError("Limite de 30 canais cadastrados.");
        next.channels.push({id:body.id,name:body.id,category:"Aprender",strict:true,restrictionOnly:true,state:body.state});
      }else source.state=body.state;
    }else if(body.action==="addVideo"){
      if(!validCategory(body.category))throw new AdminError("Selecione uma categoria.");
      const video=await verifyVideo(body.input,body.category,policy,request);
      const previous=next.videos.find(v=>v.id===video.id);
      if(previous)Object.assign(previous,video);else{
        if(next.videos.length>=500)throw new AdminError("Limite de 500 decisões individuais.");
        next.videos.push(video);
      }
    }else if(body.action==="videoState"){
      if(!validState(body.state)||typeof body.id!=="string"||!videoPattern.test(body.id))throw new AdminError("Vídeo inválido.");
      const previous=next.videos.find(v=>v.id===body.id);
      if(previous)previous.state=body.state;
      else if(body.state!=="active"){
        if(next.videos.length>=500)throw new AdminError("Limite de 500 decisões individuais.");
        next.videos.push({id:body.id,state:body.state,manual:false});
      }
    }else throw new AdminError("Ação inválida.");
    // Atomic compare-and-swap: concurrent Admin sessions must not overwrite one another.
    const collection=db.collection<KidsPolicy>("kids_shorts_policy");
    let result;
    try{result=await collection.replaceOne({_id:env,revision:policy.revision},next,{upsert:policy.revision===0})}
    catch(e){if((e as {code?:number}).code===11000)throw new AdminError("O catálogo foi alterado. Atualize e tente novamente.",409);throw e}
    if(!result.matchedCount&&!result.upsertedCount)throw new AdminError("O catálogo foi alterado. Atualize e tente novamente.",409);
    return res.json(await adminView(db,env,request));
  }catch(e){
    if(e instanceof AdminError)return res.status(e.status).json({error:e.message});
    return res.status(503).json({error:"Não foi possível consultar o YouTube ou salvar a moderação. Atualize o painel para conferir."});
  }
}
