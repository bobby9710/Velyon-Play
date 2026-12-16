import assert from "node:assert/strict";
import {test} from "node:test";
import {MongoClient} from "mongodb";
import {signSession,cookieName} from "../account-session.ts";
import handler,{identify,publishDraft,validateDraft} from "../../api/community.ts";
import {normalizeLink} from "../../src/communitySource.ts";

test("identifica fontes e preserva coordenadas do episódio",async()=>{
  const url="https://drive.google.com/file/d/aBcDeFgHiJkLm/view?usp=sharing";
  assert.equal(normalizeLink(url),"https://drive.google.com/file/d/aBcDeFgHiJkLm/preview");
  assert.throws(()=>normalizeLink("https://drive.google.com/drive/folders/example"));
  assert.throws(()=>normalizeLink("http://example.org/file.mp4"));
  assert.throws(()=>normalizeLink("https://127.0.0.1/video.mp4"));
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

test("somente a conta dona vê o envio e só o Admin pode publicar ou recusar",async t=>{
  const docs=new Map();
  t.mock.method(MongoClient.prototype,"db",()=>({collection:name=>{
    if(!docs.has(name))docs.set(name,[]);
    const data=docs.get(name);
    const matches=f=>d=>Object.entries(f).every(([k,v])=>d[k]===v);
    return {
      createIndex:async()=>"ttl",
      findOneAndUpdate:async()=>({count:1}),
      replaceOne:async(f,row)=>{data.push(row)},
      findOne:async f=>data.find(matches(f)),
      find:f=>({sort:()=>({limit:()=>({toArray:async()=>data.filter(matches(f))})})}),
      updateOne:async(f,op)=>{const d=data.find(matches(f));if(d)Object.assign(d,op.$set);else data.push({...f,...op.$set})}
    };
  }}));
  t.mock.method(MongoClient.prototype,"withSession",async fn=>fn({withTransaction:async cb=>cb()}));
  const key="a".repeat(40);
  Object.assign(process.env,{VELYON_ACCOUNT_SESSION_SECRET:key,VELYON_CATALOG_ADMIN_KEY:key,VERCEL_URL:"localhost",VELYON_MONGODB_URI:"mongodb://localhost"});
  async function call(user,body){
    const headers={host:"localhost",origin:"https://localhost"};
    if(user==="admin")headers.authorization="Bearer "+key;
    else if(user)headers.cookie=cookieName+"="+signSession(user.repeat(64),Date.now()+60000,key);
    const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.value=v},end(){}};
    await handler({headers,method:body?"POST":"GET",body},res);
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
  assert.equal(docs.get("shared_catalogs")[0].items.length,1);
});
