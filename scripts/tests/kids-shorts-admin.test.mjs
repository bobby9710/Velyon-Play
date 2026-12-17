import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultKidsPolicy,kidsChannels,kidsShorts,policyFingerprint,kidsClipState} from "../kids-shorts.ts";
import {manageKidsShorts,channelInput,videoInput} from "../kids-shorts-admin.ts";

const external="UC"+"X".repeat(22),learn=kidsChannels[1].id;
const clip=(id,channelId=learn,title="Aprender as cores")=>({id,snippet:{title,channelId,channelTitle:"Canal infantil",liveBroadcastContent:"none"},contentDetails:{duration:"PT40S"},status:{madeForKids:true,embeddable:true,privacyStatus:"public",uploadStatus:"processed"}});
const a=clip("abcdefghijk"),b=clip("bbbbbbbbbbb"),c=clip("ccccccccccc",external),bad={...clip("ddddddddddd",external),status:{...c.status,madeForKids:false}};
const videos=[a,b,c,bad];
function fakeDb(){
  const docs=new Map();
  return {collection(name){return {
    async findOne(f){const value=docs.get(name+":"+f._id);return value?structuredClone(value):null},
    async replaceOne(f,v,opts={}){
      const key=name+":"+f._id,old=docs.get(key);
      if(old&&("revision"in f)&&f.revision!==old.revision){if(opts.upsert)throw Object.assign(Error("duplicate"),{code:11000});return {matchedCount:0,upsertedCount:0}}
      if(!old&&!opts.upsert)return {matchedCount:0,upsertedCount:0};
      docs.set(key,structuredClone(v));return {matchedCount:old?1:0,upsertedCount:old?0:1};
    }
  }}};
}
async function fakeYoutube(input){
  const url=new URL(input),p=url.searchParams;
  if(url.pathname.endsWith("/channels")){
    if(p.get("part")==="snippet"){assert.equal(p.get("forHandle"),"@infantil");return Response.json({items:[{id:external,snippet:{title:"Novo canal"}}]})}
    return Response.json({items:[learn,external].filter(id=>p.get("id").split(",").includes(id)).map(id=>({id,contentDetails:{relatedPlaylists:{uploads:id}}}))});
  }
  if(url.pathname.endsWith("/playlistItems"))return Response.json({items:videos.filter(v=>v.snippet.channelId===p.get("playlistId").replace(/^UUSH/,"UC")).map(v=>({contentDetails:{videoId:v.id}}))});
  assert.ok(url.pathname.endsWith("/videos"));
  return Response.json({items:videos.filter(v=>p.get("id").split(",").includes(v.id))});
}
test("valida links e IDs sem aceitar domínios arbitrários",()=>{
  assert.deepEqual(channelInput("https://www.youtube.com/@infantil/shorts"),{forHandle:"@infantil"});
  assert.deepEqual(channelInput(learn),{id:learn});
  assert.equal(videoInput("https://youtu.be/abcdefghijk"),a.id);
  assert.equal(videoInput("https://youtube.com/shorts/abcdefghijk"),a.id);
  assert.throws(()=>videoInput("https://evil.test/shorts/abcdefghijk"));
  assert.throws(()=>channelInput("https://youtube.com.evil.test/@x"));
});
test("Admin aplica bloqueio de vídeo, canal e remoção em cache, permite restaurar, valida manual e isolamento",async()=>{
  const prev=process.env.VELYON_YOUTUBE_API_KEY;process.env.VELYON_YOUTUBE_API_KEY="fixture";
  try{
    const db=fakeDb(),env="test-admin";
    const call=(body,admin=true)=>manageKidsShorts(db,{method:body?"POST":"GET",body},{json:data=>({status:200,data}),status:n=>({json:data=>({status:n,data}),end:()=>({status:n})})},env,admin,fakeYoutube);
    assert.equal((await call(undefined,false)).status,403);
    assert.equal((await call({action:"refresh"},false)).status,403);
    let result=(await call()).data;
    assert.equal(result.clips.length,2);assert.equal(result.channels.length,kidsChannels.length);
    const send=async(action)=>{const response=await call({revision:result.revision,...action});assert.equal(response.status,200,JSON.stringify(response));result=response.data;return result};
    const pub=()=>kidsShorts(db,env,fakeYoutube);
    const ids=async()=> (await pub()).clips.map(v=>v.youtubeId);
    await send({action:"videoState",id:a.id,state:"blocked"});
    assert.deepEqual(await ids(),[b.id]);assert.equal(result.clips.find(v=>v.youtubeId===a.id).state,"blocked");
    await send({action:"channelState",id:learn,state:"blocked"});
    assert.deepEqual(await ids(),[]);
    await send({action:"videoState",id:a.id,state:"active"});
    assert.deepEqual(await ids(),[]);
    assert.equal(result.clips.find(v=>v.youtubeId===a.id).channelState,"blocked");
    await send({action:"channelState",id:learn,state:"active"});
    assert.deepEqual(await ids(),[a.id,b.id]);
    await send({action:"videoState",id:a.id,state:"removed"});
    assert.deepEqual(await ids(),[b.id]);
    await send({action:"refresh"});
    assert.deepEqual(await ids(),[b.id]);
    await send({action:"videoState",id:a.id,state:"active"});
    assert.deepEqual(await ids(),[a.id,b.id]);
    assert.equal((await call({revision:0,action:"videoState",id:b.id,state:"blocked"})).status,409);
    assert.equal((await call({revision:result.revision,action:"addVideo",input:bad.id,category:"Aprender"})).status,400);
    await send({action:"addVideo",input:c.id,category:"Aprender"});
    assert.ok((await ids()).includes(c.id));
    await send({action:"channelState",id:external,state:"blocked"});
    assert.ok(!(await ids()).includes(c.id));
    await send({action:"channelState",id:external,state:"active"});
    assert.ok((await ids()).includes(c.id));
    await send({action:"addChannel",input:"@infantil",category:"Aprender"});
    assert.equal(result.channels.find(ch=>ch.id===external).restrictionOnly,false);
    await send({action:"channelState",id:external,state:"removed"});
    assert.ok(!(await ids()).includes(c.id));
    assert.equal((await kidsShorts(db,"isolated",fakeYoutube)).clips.length,2);
  }finally{if(prev===undefined)delete process.env.VELYON_YOUTUBE_API_KEY;else process.env.VELYON_YOUTUBE_API_KEY=prev}
});
test("Somente Shorts exclui uploads comuns mesmo com hashtag e invalida cache ao mudar o modo",async()=>{
  const prev=process.env.VELYON_YOUTUBE_API_KEY;process.env.VELYON_YOUTUBE_API_KEY="fixture";
  try{
    const db=fakeDb(),env="mode",normal=clip(b.id,learn,"Aprender #Shorts");
    let uploads=0,failed=false;
    const yt=async input=>{
      const url=new URL(input),p=url.searchParams;
      if(url.pathname.endsWith("/playlistItems")){
        const shorts=p.get("playlistId").startsWith("UUSH");
        if(shorts&&failed)return new Response("",{status:404});
        if(!shorts)uploads++;
        return Response.json({items:(shorts?[a]:[normal]).map(v=>({contentDetails:{videoId:v.id}}))});
      }
      if(url.pathname.endsWith("/videos"))return Response.json({items:[a,normal]});
      return fakeYoutube(input);
    };
    const call=body=>manageKidsShorts(db,{method:"POST",body},{json:data=>({status:200,data}),status:n=>({json:data=>({status:n,data})})},env,true,yt);
    const ids=async()=> (await kidsShorts(db,env,yt)).clips.map(v=>v.youtubeId);
    assert.deepEqual(await ids(),[a.id]);assert.equal(uploads,0);
    const edit=(revision,shortsOnly)=>call({action:"channelMode",revision,id:learn,shortsOnly});
    assert.equal((await edit(0,"false")).status,400);
    assert.equal((await edit(0,false)).status,200);
    assert.deepEqual(await ids(),[a.id,b.id]);assert.equal(uploads,1);
    assert.equal((await edit(1,true)).status,200);
    assert.deepEqual(await ids(),[a.id]);assert.equal(uploads,1);
    failed=true;
    assert.deepEqual((await call({action:"refresh"})).data.clips,[]);
    assert.equal(uploads,1);
  }finally{if(prev===undefined)delete process.env.VELYON_YOUTUBE_API_KEY;else process.env.VELYON_YOUTUBE_API_KEY=prev}
});
test("Classificação dos doze temas e quatro faixas, com prioridade para decisões individuais",async()=>{
  const {topics,detectTopic,goals,suggestedAges,preference}=await import("../../src/kidsTopics.ts");
  assert.deepEqual(["Vogais","Cantiga","Planetas","Fábula","Animais","Higiene","Pintura","Dança","Empatia","Geografia","Animação","Quiz"].map(detectTopic),topics);
  assert.equal(goals.reduce((n,g)=>n+g[1],0),300);
  assert.deepEqual(suggestedAges("Tecnologia","Manual do Mundo","Ciência"),[3]);
  assert.deepEqual(suggestedAges("Cores","Mundo Bita","Educação"),[0,1]);
  assert.equal(preference("Quintal da Cultura",1),0);
  const prev=process.env.VELYON_YOUTUBE_API_KEY;process.env.VELYON_YOUTUBE_API_KEY="fixture";
  try{
    const db=fakeDb(),env="classify";
    const classify=(revision,kind,id,category,age)=>manageKidsShorts(db,{method:"POST",body:{action:"classify",revision,kind,id,category,age}},{json:data=>({status:200,data}),status:n=>({json:data=>({status:n,data})})},env,true,fakeYoutube);
    assert.equal((await classify(0,"channel",learn,"Ciência",4)).status,400);
    assert.equal((await classify(0,"channel",learn,"Ciência",2)).status,200);
    assert.equal((await classify(1,"video",a.id,"Natureza",1)).status,200);
    const feed=async()=> (await kidsShorts(db,env,fakeYoutube)).clips.map(c=>[c.category,c.ages]);
    assert.deepEqual(await feed(),[["Natureza",[1]],["Ciência",[2]]]);
    await classify(2,"video",a.id,"Automática",-1);
    assert.deepEqual(await feed(),[["Ciência",[2]],["Ciência",[2]]]);
    await classify(3,"channel",learn,"Automática",-1);
    assert.deepEqual(await feed(),[["Educação",[0,1]],["Educação",[0,1]]]);
  }finally{if(prev===undefined)delete process.env.VELYON_YOUTUBE_API_KEY;else process.env.VELYON_YOUTUBE_API_KEY=prev}
});
