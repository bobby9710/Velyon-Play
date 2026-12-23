import assert from "node:assert/strict";
import {test} from "node:test";
import {MongoClient} from "mongodb";
import {signSession,cookieName} from "../account-session.ts";
import handler,{identify,publishDraft,validateDraft} from "../../api/community.ts";
import {cleanCommunityName} from "../community-title.ts";
import {frameData} from "../community-artwork.ts";
import {normalizeLink} from "../../src/communitySource.ts";

test("identifica fontes e preserva coordenadas do episódio",async()=>{
  const url="https://drive.google.com/file/d/aBcDeFgHiJkLm/view?usp=sharing";
  assert.equal(normalizeLink(url),"https://drive.google.com/file/d/aBcDeFgHiJkLm/preview");
  assert.throws(()=>normalizeLink("https://drive.google.com/drive/folders/example"));
  assert.throws(()=>normalizeLink("http://example.org/file.mp4"));
  assert.throws(()=>normalizeLink("https://127.0.0.1/video.mp4"));
  assert.equal(normalizeLink("https://example.org/filme.mkv"),"https://example.org/filme.mkv");
  assert.throws(()=>normalizeLink("https://127.0.0.1/video.mkv"));
  process.env.TMDB_READ_TOKEN="fixture";
  const draft=await identify(url,"",async input=>String(input).includes("drive.google.com")
    ?new Response("<title>Minha.Serie.S02E04.Piloto.mp4 - Google Drive</title>")
    :Response.json({results:[{name:"Minha Série",overview:"Sinopse",poster_path:"/abc.jpg",first_air_date:"2022-01-01"}]}));
  assert.deepEqual([draft.kind,draft.season,draft.episode,draft.year,draft.description],["Série",2,4,2022,"Sinopse"]);
  const next=publishDraft({version:1,revision:0,items:[]},validateDraft(draft));
  assert.equal(next.items[0].stream,normalizeLink(url));
  assert.throws(()=>publishDraft(next,draft));
  assert.throws(()=>publishDraft(next,{...draft,url:"https://example.org/test.mp4"}));
  delete process.env.TMDB_READ_TOKEN;
  const yt=await identify("https://youtu.be/abcdefghijk","",async()=>Response.json({title:"Vídeo teste"}));
  assert.equal(yt.title,"Vídeo teste");
  assert.equal(yt.url,"https://www.youtube.com/watch?v=abcdefghijk");
});

test("limpa o nome de download sem perder episódios e busca somente o título real",async()=>{
  const file="YTSave.to_YouTube_Media_cWr6tsGeWj4_Não-É-Um-Monstro-Filme-Completo_001_1080p (1).mp4";
  assert.equal(cleanCommunityName(file),"Não É Um Monstro");
  assert.equal(cleanCommunityName("Solo.Leveling.S02E04.1080p.WEB-DL.mp4"),"Solo Leveling S02E04");
  assert.equal(cleanCommunityName("1917.mp4"),"1917");
  assert.equal(cleanCommunityName("Obra.Ficticia.2025.WEB-DL.1080p.x264.DUAL.5.1-ENCODER.mkv"),"Obra Ficticia 2025");
  process.env.TMDB_READ_TOKEN="fixture";
  const d=await identify("https://example.org/upload.mp4",file,async input=>{
    const query=new URL(input).searchParams.get("query");
    assert.equal(query,"Não É Um Monstro");
    return Response.json({results:[{title:"Não é um monstro",poster_path:"/poster.jpg",overview:"Sinopse oficial",release_date:"2020-01-01"}]});
  });
  assert.equal(d.title,"Não é um monstro");
  assert.equal(d.image,"https://image.tmdb.org/t/p/w780/poster.jpg");
  delete process.env.TMDB_READ_TOKEN;
  assert.equal(frameData("data:image/svg+xml;base64,PHN2Zz4="),undefined);
});

test("somente a conta dona vê o envio e só o Admin pode publicar ou recusar",async t=>{
  const docs=new Map();
  t.mock.method(MongoClient.prototype,"db",()=>({collection:name=>{
    if(!docs.has(name))docs.set(name,[]);
    const data=docs.get(name);
    const matches=f=>d=>Object.entries(f).every(([k,v])=>v&&typeof v==="object"&&"$ne" in v?d[k]!==v.$ne:d[k]===v);
    return {
      createIndex:async()=>"ttl",
      findOneAndUpdate:async()=>({count:1}),
      replaceOne:async(f,row,options={})=>{const index=data.findIndex(matches(f));if(index>=0){data[index]=row;return {matchedCount:1}}if(options.upsert){data.push(row);return {upsertedCount:1}}return {matchedCount:0}},
      findOne:async f=>data.find(matches(f)),
      find:f=>({sort:()=>({limit:()=>({toArray:async()=>data.filter(matches(f))})})}),
      updateOne:async(f,op)=>{const d=data.find(matches(f));if(d)Object.assign(d,op.$set);else data.push({...f,...op.$set});return {matchedCount:d?1:0}}
    };
  }}));
  t.mock.method(MongoClient.prototype,"withSession",async fn=>fn({withTransaction:async cb=>cb()}));
  const key="a".repeat(40);
  Object.assign(process.env,{VELYON_ACCOUNT_SESSION_SECRET:key,VELYON_CATALOG_ADMIN_KEY:key,VERCEL_URL:"localhost",VELYON_MONGODB_URI:"mongodb://localhost"});
  async function call(user,body,query={}){
    const headers={host:"localhost",origin:"https://localhost"};
    if(user==="admin")headers.authorization="Bearer "+key;
    else if(user)headers.cookie=cookieName+"="+signSession(user.repeat(64),Date.now()+60000,key);
    const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.value=v},end(v){this.bytes=v}};
    await handler({headers,method:body?"POST":"GET",body,query},res);
    return res;
  }
  assert.equal((await call(null)).code,401);
  const draft=await identify("https://example.org/Test.S01E03.Piloto.mp4");
  draft.image="https://example.org/image.jpg";
  assert.equal((await call("b",{action:"submit",draft})).code,400);
  assert.equal((await call("b",{action:"submit",authorized:true,draft})).code,200);
  assert.equal((await call("c")).value.list.length,0);
  const [row]=(await call("admin")).value.list;
  const approve={action:"approve",created:row.created,id:row._id,draft};
  assert.equal((await call("b",approve)).code,403);
  assert.equal((await call("admin",approve)).value.catalog.items.length,1);
  assert.equal((await call("admin",approve)).code,400);
  assert.equal((await call("b")).value.list[0].status,"Aprovado");
  await call("c",{action:"submit",authorized:true,draft});
  const [other]=(await call("admin")).value.list;
  await call("admin",{action:"reject",id:other._id,created:other.created,reason:"Duplicado"});
  assert.equal((await call("c")).value.list[0].status,"Recusado");
  assert.equal((await call("admin",null,{status:"Aprovado"})).value.list.length,1);
  assert.equal((await call("admin",null,{status:"Recusado"})).value.list[0].reason,"Duplicado");
  assert.equal((await call("admin",null,{status:"Todos"})).value.list.length,2);
  assert.equal((await call("admin",null,{status:"invalid"})).code,400);
  assert.equal((await call("b",null,{status:"Todos"})).value.list.length,1);
  assert.equal(docs.get("shared_catalogs")[0].items.length,1);
  const frame="data:image/jpeg;base64,"+Buffer.from([255,216,255,224,0,0,0,0,0,0,0,0,0,0,255,217]).toString("base64");
  const missing={...draft,title:"Curta",kind:"Filme",seriesTitle:"",url:"https://example.org/curta.mp4",image:""};
  await call("b",{action:"submit",authorized:true,draft:missing,frame});
  const [pending]=(await call("admin")).value.list;
  assert.match(pending.draft.image,/\/api\/community\?cover=/);
  assert.equal((await call(null,null,{cover:pending._id})).code,404);
  assert.equal((await call("c",null,{cover:pending._id})).code,404);
  assert.deepEqual((await call("admin",null,{cover:pending._id})).bytes,frameData(frame).bytes);
  const approved=await call("admin",{action:"approve",id:pending._id,created:pending.created,draft:pending.draft});
  assert.equal(approved.code,200);
  assert.equal(approved.value.catalog.items[0].image,pending.draft.image);
  assert.deepEqual((await call(null,null,{cover:pending._id})).bytes,frameData(frame).bytes);
  // Existing pending entries without a frame can be published with a clearly provisional cover.
  await call("c",{action:"submit",authorized:true,draft:{...missing,url:"https://example.org/antigo.mp4"}});
  const [old]=(await call("admin")).value.list;
  const recovery=await call("admin",{action:"recover",id:old._id,created:old.created,draft:old.draft});
  assert.equal(recovery.value.placeholder,true);
  const publication=await call("admin",{action:"approve",id:old._id,created:old.created,draft:recovery.value.draft});
  assert.equal(publication.code,200);
  assert.match((await call(null,null,{cover:old._id})).bytes,/Velyon Play/);
});
