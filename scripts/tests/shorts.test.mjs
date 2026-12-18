import {test} from "node:test";
import assert from "node:assert/strict";
import {searchShorts,shorts,recommend} from "../shorts.ts";
import {uploadFolders} from "../../src/communityCategory.ts";
import {validateDraft} from "../../api/community.ts";
test("Shorts filtra buscas e ordena por afinidade de canal",async()=>{
  const {clips}=await searchShorts("fixture","",async url=>{
    const query=new URL(url).searchParams;
    assert.equal(query.get("videoDuration"),"short");
    assert.equal(query.get("videoEmbeddable"),"true");
    return Response.json({items:["abcdefghijk","bbbbbbbbbbb","ccccccccccc","invalid"].map((videoId,i)=>({id:{videoId},snippet:{title:"Teste",channelTitle:i?"B":"A"}}))});
  });
  assert.equal(clips.length,3);
  assert.equal(recommend(clips,new Set(["yt-bbbbbbbbbbb"]))[0].author,"B");
  const d={title:"Vídeo",kind:"Filme",genre:"Shorts",durationMinutes:2,seriesTitle:"",image:"",description:"",url:"https://example.org/x.mp4"};
  assert.deepEqual(uploadFolders(validateDraft(d)),["Shorts","Vídeo"]);
  assert.throws(()=>validateDraft({...d,durationMinutes:4}));
});
test("curtidas idempotentes, favoritos privados e comentários compartilhados por vídeo",async()=>{
  const docs={};
  const db={collection(name){
    const list=docs[name]??=[];
    const matches=f=>d=>Object.entries(f).every(([k,v])=>v?.$regex?new RegExp(v.$regex).test(d[k]):d[k]===v);
    return {
      updateOne:(f,op)=>{let d=list.find(matches(f));if(!d){d={...f};list.push(d)}Object.assign(d,op.$set)},
      findOne:f=>list.find(matches(f)),findOneAndUpdate:()=>({count:1}),
      find:f=>({sort:()=>({limit:()=>({toArray:()=>list.filter(matches(f))})})}),
      countDocuments:f=>list.filter(matches(f)).length,insertOne:d=>list.push(d),
      deleteOne:f=>{const i=list.findIndex(matches(f));if(i>=0)list.splice(i,1)}
    };
  }};
  const call=(account,body,profile="default")=>shorts(db,{query:{profile,clip:"yt-abcdefghijk"},method:body?"POST":"GET",body},
    {json:data=>data,status:n=>({end:()=>n})},account,"production",false);
  await call("a",{action:"liked",value:true});
  assert.equal((await call("a",{action:"liked",value:true})).likes,1);
  assert.equal((await call("a",{action:"saved",value:true})).saved,true);
  assert.equal((await call("a",null,"a".repeat(36))).saved,false);
  assert.equal((await call("b")).liked,false);
  const result=await call("a",{action:"comment",text:"Olá",name:"Perfil"});
  const id=result.comments[0].id;
  assert.equal((await call("b",{action:"delete",id})).count,1);
  assert.equal((await call("a",{action:"delete",id})).count,0);
  assert.equal(await call("a",{action:"comment",text:" "}),400);
});

test("Kids exclui vídeos sem MadeForKids, canais externos e títulos ou duração incompatíveis",async()=>{
  const {kidsClip,kidsChannels,fetchKidsShorts}=await import("../kids-shorts.ts");
  const make=(channel,title,id="abcdefghijk")=>({id,snippet:{title,channelId:channel,channelTitle:"Canal infantil",liveBroadcastContent:"none"},contentDetails:{duration:"PT1M20S"},status:{madeForKids:true,embeddable:true,privacyStatus:"public",uploadStatus:"processed"}});
  const maria=kidsChannels[0].id,learn=kidsChannels[1].id,quiz=kidsChannels.find(c=>c.category==="Desafios").id;
  const good=make(maria,"Brincando de escola");
  const educational=make(learn,"Aprenda as vogais","bbbbbbbbbbb");
  const challenge=make(quiz,"Adivinhe a música","ccccccccccc");
  assert.equal(kidsClip(good).category,"Movimento");
  assert.equal(kidsClip(educational).category,"Educação");
  assert.equal(kidsClip(challenge).category,"Desafios educativos");
  for(const invalid of [
    make("external","Aprenda a contar"),make(maria,"Pegadinha assustadora"),make(quiz,"Ganhei dinheiro"),
    {...good,status:{...good.status,madeForKids:false}},{...good,status:{...good.status,madeForKids:undefined}},
    {...good,status:{...good.status,embeddable:false}},{...good,status:{...good.status,privacyStatus:"private"}},
    {...good,contentDetails:{duration:"PT3M1S"}},{...good,contentDetails:{duration:"PT1M",contentRating:{ytRating:"ytAgeRestricted"}}},
    {...good,contentDetails:{duration:"PT1M",regionRestriction:{blocked:["BR"]}}},
    {...good,snippet:{...good.snippet,liveBroadcastContent:"live"}}
  ])assert.equal(kidsClip(invalid),undefined);
  const clips=await fetchKidsShorts("fixture",async input=>{
    const url=new URL(input),path=url.pathname,params=url.searchParams;
    if(path.endsWith("/channels")){
      assert.ok(params.get("id").includes(maria));
      return Response.json({items:[maria,learn,quiz].map(id=>({id,contentDetails:{relatedPlaylists:{uploads:id}}}))});
    }
    if(path.endsWith("/playlistItems")){
      const item=[good,educational,challenge].find(v=>v.snippet.channelId===params.get("playlistId").replace(/^UUSH/,"UC"));
      return Response.json({items:[{contentDetails:{videoId:item.id}}]});
    }
    assert.ok(path.endsWith("/videos"));
    assert.equal(params.get("part"),"snippet,contentDetails,status");
    return Response.json({items:[good,educational,challenge,make("external","Quiz infantil","ddddddddddd")]});
  });
  assert.deepEqual(clips.map(v=>v.category),["Movimento","Educação","Desafios educativos"]);
});
test("endpoint Kids é somente leitura, sem perfil, comentários ou recomendações adultas",async()=>{
  const {defaultKidsPolicy,policyFingerprint,kidsChannels}=await import("../kids-shorts.ts");
  const policy=defaultKidsPolicy("testing");
  const cache={_id:"testing:kids:v2",fingerprint:policyFingerprint(policy),until:Date.now()+10000,clips:[{fromShorts:true,id:"yt-abcdefghijk",youtubeId:"abcdefghijk",channelId:kidsChannels[1].id,category:"Educação",ages:[0,1],title:"Cores",author:"Escola"}]};
  const db={collection(name){return {findOne:f=>name==="kids_shorts_policy"?policy:(assert.equal(f._id,cache._id),cache)}}};
  const call=(query,method="GET")=>shorts(db,{query:{kids:"1",...query},method},{json:x=>x,status:n=>({end:()=>n,json:()=>({status:n})})},"account","testing",false);
  const result=await call({});
  assert.deepEqual(result.clips,cache.clips);
  assert.equal(result.more,false);
  assert.equal(await call({clip:"yt-abcdefghijk"}),403);
  assert.equal(await call({},"POST"),403);
  assert.equal(await call({moderate:"1"}),403);
  assert.equal((await call({manage:"1"})).status,403);
});
test("legendas do YouTube são desligadas uma vez na inicialização quando o SDK permite",async()=>{
  const {defaultCaptionsOff}=await import("../../src/youtubeCaptions.ts");
  let loaded=false,calls=0;
  const player={getOptions:()=>loaded?["captions"]:[],unloadModule:m=>{assert.equal(m,"captions");calls++}};
  const off=defaultCaptionsOff();
  off(player);assert.equal(calls,0);
  loaded=true;off(player);off(player);assert.equal(calls,1);
  defaultCaptionsOff()({});
});

test("Shorts tenta captions e cc separadamente com SDK parcial, eventos recursivos e janela limitada",async()=>{
  const {shortsCaptionsOff}=await import("../../src/youtubeCaptions.ts");
  let time=1000,loaded=false,changes=0;
  const calls=[];
  const off=shortsCaptionsOff(()=>time);
  const player={unloadModule(m){
    calls.push(m);
    if(m==="captions")throw Error("not supported");
    if(loaded){loaded=false;changes++;off(player);}
  }};
  off({}); // Missing SDK method must not consume the retry window.
  off(player);off(player);
  assert.deepEqual(calls,["captions","cc"]);
  time+=800;loaded=true;off(player);
  assert.equal(changes,1);
  assert.equal(calls.length,4);
  time+=4500;loaded=true;off(player);
  assert.equal(changes,1);assert.equal(calls.length,4);
  // A new Short gets its own startup window.
  const next=shortsCaptionsOff(()=>time);next(player);
  assert.equal(changes,2);
});

test("Kids prioriza Shorts antes do limite, alterna canais e mantém fallback de uploads",async()=>{
  const {fetchKidsShorts,kidsChannels}=await import("../kids-shorts.ts");
  const sources=[kidsChannels[1],kidsChannels[2]].map(c=>({...c,shortsOnly:false})), [a,b]=sources.map(s=>s.id);
  const make=(channelId,n,title="Aprender as cores")=>({id:String(n).padStart(11,"0"),snippet:{channelId,title,liveBroadcastContent:"none"},contentDetails:{duration:"PT45S"},status:{madeForKids:true,embeddable:true,privacyStatus:"public",uploadStatus:"processed"}});
  const normal=Array.from({length:25},(_,i)=>make(a,i));
  const short=make(a,30),second=make(a,31),another=make(b,32),tagged=make(b,33,"Aprender #Shorts"),bad=make(a,34);
  bad.status.madeForKids=false;
  const all=[...normal,tagged,short,second,another,bad];
  const fetchFeed=(fail)=>fetchKidsShorts("fixture",async input=>{
    const url=new URL(input),p=url.searchParams;
    if(url.pathname.endsWith("/channels"))return Response.json({items:[a,b].map(id=>({id,contentDetails:{relatedPlaylists:{uploads:id}}}))});
    if(url.pathname.endsWith("/playlistItems")){
      const list=p.get("playlistId");
      if(fail&&list.startsWith("UUSH"))return new Response("",{status:404});
      const rows=list==="UUSH"+a.slice(2)?[short,second,bad]:list==="UUSH"+b.slice(2)?[another]:list===a?[...normal,short]:[tagged];
      return Response.json({items:rows.map(v=>({contentDetails:{videoId:v.id}}))});
    }
    return Response.json({items:all.filter(v=>p.get("id").split(",").includes(v.id))});
  },sources);
  const result=await fetchFeed(false);
  assert.deepEqual(result.slice(0,4).map(v=>v.youtubeId),[short.id,another.id,second.id,tagged.id]);
  assert.equal(result.filter(v=>v.channelId===a).length,24);
  assert.equal(new Set(result.map(v=>v.id)).size,result.length);
  assert.ok(!result.some(v=>v.youtubeId===bad.id));
  const fallback=await fetchFeed(true);
  assert.equal(fallback[0].youtubeId,tagged.id);
  assert.ok(fallback.some(v=>v.youtubeId===normal[0].id));
});

test("Kids captions wait for the reported module and send one command per clip",async()=>{
  const {kidsShortsCaptionsOff}=await import("../../src/youtubeCaptions.ts");
  let time=0,options=[],calls=[];
  const off=kidsShortsCaptionsOff(()=>time);
  const player={getOptions:()=>options,unloadModule(module){calls.push(module);off(player)}};
  off(player);off(player);
  assert.deepEqual(calls,[]);
  options=["cc"];time=800;off(player);time=1500;off(player);
  assert.deepEqual(calls,["cc"]);
  const next=kidsShortsCaptionsOff(()=>time);
  options=["captions"];next(player);next(player);
  assert.deepEqual(calls,["cc","captions"]);
  const expired=kidsShortsCaptionsOff(()=>time);time+=5001;expired(player);
  assert.deepEqual(calls,["cc","captions"]);
});
