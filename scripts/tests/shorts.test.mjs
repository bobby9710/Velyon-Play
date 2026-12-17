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
