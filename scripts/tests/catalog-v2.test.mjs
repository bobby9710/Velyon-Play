import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import {MongoClient,BSON} from "mongodb";
import {CatalogStore,planRows,assertLegacyFits} from "../catalog-store.ts";
import {parseSharedCatalog,sharedCatalogMaxBytes} from "../../src/sharedCatalog.ts";
import {applyCatalogDelta,catalogDelta} from "../../src/catalogProtocol.ts";
import {createHandler} from "../../api/catalog-shared.ts";
import {publishDraft} from "../../api/community.ts";
import {rankSearch} from "../../src/discoverySearch.ts";
import {buildHome} from "../../src/homeShelves.ts";
import {memoryDatabase} from "./catalog-memory-fixture.mjs";

const item=i=>({
  id:"shared-fixture-"+i,title:"Conteúdo fictício "+i,kind:i%5===0?"Série":i%7===0?"Anime":"Filme",
  genre:i%3===0?"Musical":"Animação",description:"Sinopse fictícia. ".repeat(100),
  image:"https://example.invalid/capas/"+i+".jpg",stream:"https://example.invalid/videos/"+i+".mp4",
  sourcePage:"https://example.invalid/videos/"+i+".mp4",license:"Fixture, sem mídia real",
  addedAt:i,kidsApproved:i%3===0,audioLanguages:["pt-BR"],subtitleLanguages:["pt-BR"],metadataSources:["TMDB","TheTVDB"],
  ...(i%5===0||i%7===0?{seriesId:"shared-series-"+Math.floor(i/100),seriesTitle:"Série fictícia "+Math.floor(i/100),season:1,episode:i%100+1}:{}),
});
// Keep series fields out of films even when a generator contains overlapping predicates.
const fixture=(count,start=0)=>Array.from({length:count},(_,n)=>item(n+start));
const driveEdit={key:"drive-private-fixture",title:"Edição particular",genre:"Drama",description:"privado",audio:"pt-BR",subtitles:false,metadataSources:["TMDB"]};
const catalog=(items,revision=1)=>parseSharedCatalog({version:1,revision,items,driveEdits:[driveEdit],featuredIds:[items[0]?.id].filter(Boolean),hiddenShelves:["Música"],shelfOrder:["series","recentes"]});
const json=v=>JSON.parse(JSON.stringify(v));

test("delta preserves all fields, deletes, reorder, shelf and private Drive settings",()=>{
  const before=catalog(fixture(8));
  const after=parseSharedCatalog({...before,items:[{...before.items[2],kidsApproved:true},before.items[0],...before.items.slice(3),item(99)],driveEdits:[],
    featuredIds:[before.items[0].id],shelfOrder:["recentes","series"]});
  const delta=catalogDelta(before,after);
  assert.equal(delta.items.upsert.length,2);
  assert.deepEqual(delta.items.remove,[before.items[1].id]);
  assert.deepEqual(delta.driveEdits.remove,[driveEdit.key]);
  assert.deepEqual(json(applyCatalogDelta(before,json(delta))),json(after));
  assert.throws(()=>applyCatalogDelta(before,{...delta,items:{...delta.items,order:["shared-invalid"]}}),/Ordem/);
  assert.throws(()=>applyCatalogDelta(before,{...delta,items:{...delta.items,upsert:[item(99),item(99)]}}),/duplicada/);
  assert.throws(()=>applyCatalogDelta(before,{...delta,items:{...delta.items,remove:["shared-missing"]}}),/Remoção/);
});
test("10,000 fictional items: size exceeds BSON and legacy API, one update stays small",()=>{
  const start=performance.now();
  const before=catalog(fixture(10000));
  const after=parseSharedCatalog({...before,items:before.items.map((v,i)=>i===5555?{...v,title:"Atualizado"}:v)});
  const delta=catalogDelta(before,after);
  const total=Buffer.byteLength(JSON.stringify(before));
  assert.ok(total>16*1024*1024);
  assert.throws(()=>assertLegacyFits(before),/3 MB/);
  assert.equal(delta.items.upsert.length,1);
  assert.ok(Buffer.byteLength(JSON.stringify(delta))<4096);
  assert.deepEqual(json(applyCatalogDelta(before,json(delta))),json(after));
  assert.equal(before.items.filter(x=>x.kidsApproved).length,3334);
  const home=buildHome(before.items,[],[],[],before);
  assert.ok(home.shelves.length>0);
  assert.ok(!home.shelves.some(s=>s.key==="Música"));
  const rows=planRows("catalog-fixture","items",[],before.items);
  const updated=planRows("catalog-fixture","items",rows,after.items);
  assert.equal(updated.filter((r,i)=>JSON.stringify(r)!==JSON.stringify(rows[i])).length,1);
  const prepend=planRows("catalog-fixture","items",rows,[item(10000),...before.items]);
  assert.deepEqual(prepend.slice(1).map(r=>r.position),rows.map(r=>r.position));
  console.log("10k fixture: "+total+" bytes, delta "+Buffer.byteLength(JSON.stringify(delta))+" bytes, "+Math.round(performance.now()-start)+" ms (in-memory)");
});

const uri=process.env.VELYON_TEST_MONGO_URI;
async function repositoryContract(client,db,label){
  const scope="catalog-preview";
  const store=new CatalogStore(client,db,scope);
  const legacy=db.collection("shared_catalogs"),entries=db.collection("shared_catalog_v2_entries");
  const state=db.collection("shared_catalog_v2_state");
  const original=catalog(fixture(1000));
  const read=()=>store.transaction(s=>store.read(s));
  const mutate=(body,modern=true)=>store.transaction(s=>store.mutate(s,body,modern));
  const pages=async(showDrive,kind)=>{
    let cursor,items=[],edits=[],first,requests=0,maxBytes=0;
    do{
      const page=await store.transaction(s=>store.page(s,cursor,showDrive,kind));
      assert.equal(page.format,2);
      first??=page;
      assert.equal(page.revision,first.revision);
      assert.ok(page.items.length<=200);
      maxBytes=Math.max(maxBytes,Buffer.byteLength(JSON.stringify(page)));
      assert.ok(maxBytes<sharedCatalogMaxBytes);
      items.push(...page.items);edits.push(...page.driveEdits??[]);
      if(!showDrive)assert.equal(page.driveEdits,undefined);
      cursor=page.nextCursor;requests++;
    }while(cursor);
    return {items,edits,first,requests,maxBytes};
  };
  const adminKey="fixture-admin-key-".repeat(3);
  const oldEnv={...process.env};
  Object.assign(process.env,{VELYON_MONGODB_URI:"mongodb://fixture",VELYON_CATALOG_ADMIN_KEY:adminKey,VELYON_DRIVE_PUBLIC:"0"});
  const handler=createHandler(()=>{throw Error("Unexpected legacy adapter")},()=>store);
  async function call(method,{modern=false,body,cursor,key,kind,search,type}={}){
    const headers={origin:"https://localhost",...(modern&&{accept:"application/json; velyon-catalog=2"}),...(key&&{authorization:"Bearer "+key})};
    let status=200,data;
    await handler({method,headers,body,url:"/api/catalog-shared?"+new URLSearchParams({...cursor&&{cursor},...kind&&{kind},...search!==undefined&&{search},...type&&{type}})},{
      setHeader(){},status(code){status=code;return this},json(v){data=json(v)},end(){}
    });
    return {status,data};
  }
  try{
    await legacy.insertOne({...original,_id:scope});
    // Dry-run is read-only, before indexes/collections exist.
    const dry=await store.transaction(s=>store.migrate(s,false));
    assert.equal(dry.items,1000);
    assert.equal(await state.countDocuments(),0);
    assert.equal((await legacy.findOne({_id:scope})).migrated,undefined);
    await store.ensureIndexes();
    const indexes=await entries.indexes();
    assert.ok(indexes.some(i=>i.name==="catalog_identity"&&i.unique));
    assert.ok(indexes.some(i=>i.name==="catalog_episode"&&i.unique));
    assert.ok(indexes.some(i=>i.name==="catalog_page"));
    const fallback=await call("GET",{modern:true,key:adminKey});
    assert.deepEqual(fallback.data,json(original));
    await store.transaction(s=>store.migrate(s,true));
    assert.equal(await entries.countDocuments({scope,group:"items"}),1000);
    assert.deepEqual(json((await read()).catalog),json(original));
    assert.ok((await store.transaction(s=>store.migrate(s,true))).alreadyMigrated);
    assert.deepEqual(json((await legacy.findOne({_id:scope})).items),json(original.items));
    assert.deepEqual((await call("GET",{key:adminKey})).data,json(original));
    const pub=await pages(false),priv=await pages(true);
    assert.deepEqual(json(pub.items),json(original.items));
    assert.deepEqual(json(priv.edits),json(original.driveEdits));
    assert.equal((await call("GET",{modern:true,key:"wrong"})).status,401);
    assert.equal((await call("GET",{modern:true,cursor:"bad"})).status,400);
    const films=await pages(false,"Filme"),episodes=await pages(false,"episodic");
    assert.deepEqual(json(films.items),json(original.items.filter(i=>i.kind==="Filme")));
    assert.deepEqual(json(episodes.items),json(original.items.filter(i=>i.kind!=="Filme")));
    assert.equal(films.first.scopedQueries,true);
    assert.equal(films.first.kind,"Filme");
    assert.equal((await call("GET",{modern:true,kind:"episodic",cursor:films.first.nextCursor})).status,409);
    assert.equal((await call("GET",{modern:true,kind:"Filme",key:adminKey})).status,400);
    assert.equal((await call("GET",{modern:true,kind:"invalid"})).status,400);
    assert.equal((await call("GET",{kind:"Filme"})).status,400);
    assert.equal(films.first.searchQueries,true);
    const firstSearch=await call("GET",{modern:true,search:"conteudo",type:"Filme"});
    assert.equal(firstSearch.status,200);
    const expected=rankSearch(original.items,"conteudo","Filme").map(h=>h.item.id);
    assert.equal(firstSearch.data.total,expected.length);
    assert.deepEqual(firstSearch.data.items.map(i=>i.id),expected.slice(0,48));
    assert.equal(firstSearch.data.driveEdits,undefined);
    const secondSearch=await call("GET",{modern:true,search:"conteudo",type:"Filme",cursor:firstSearch.data.nextCursor});
    assert.deepEqual(secondSearch.data.items.map(i=>i.id),expected.slice(48,96));
    assert.equal((await call("GET",{modern:true,search:"outro",type:"Filme",cursor:firstSearch.data.nextCursor})).status,409);
    assert.equal((await call("GET",{modern:true,search:"conteudo",type:"Filme",cursor:"bad"})).status,400);
    assert.equal((await call("GET",{modern:true,search:"conteudo",key:adminKey})).status,400);
    assert.equal((await call("GET",{search:"conteudo"})).status,400);
    const other=new CatalogStore(client,db,"catalog-production");
    assert.equal((await other.transaction(s=>other.read(s))).catalog.items.length,0);
    // A Kids edit changes only one doc and a settings revision, not 1,000 docs.
    const page1=(await call("GET",{modern:true})).data;
    const unchanged=await entries.findOne({scope,key:original.items[2].id});
    const next=parseSharedCatalog({...original,items:original.items.map((v,i)=>i===1?{...v,kidsApproved:true,metadataSources:["OMDb"]}:v)});
    const delta=catalogDelta(original,next);
    assert.equal((await call("POST",{modern:true,body:delta})).status,401);
    const saved=await call("POST",{modern:true,body:delta,key:adminKey});
    assert.deepEqual(saved,{status:200,data:{format:2,revision:2}});
    assert.deepEqual((await entries.findOne({scope,key:original.items[2].id}))._id,unchanged._id);
    assert.equal((await call("GET",{modern:true,cursor:page1.nextCursor})).status,409);
    assert.equal((await call("GET",{modern:true,search:"conteudo",type:"Filme",cursor:firstSearch.data.nextCursor})).status,409);
    assert.equal((await call("POST",{modern:true,key:adminKey,body:delta})).status,409);
    assert.equal((await call("POST",{modern:true,key:adminKey,body:{...delta,padding:"a".repeat(sharedCatalogMaxBytes)}})).status,413);
    const privatePage=(await call("GET",{modern:true,key:adminKey})).data;
    assert.equal((await call("GET",{modern:true,cursor:privatePage.nextCursor})).status,409);
    assert.equal((await call("GET",{modern:true,cursor:privatePage.nextCursor,key:adminKey})).status,200);
    // Rollback restores LATEST data, not the original migration snapshot.
    await store.transaction(s=>store.rollback(s,false));
    await store.transaction(s=>store.rollback(s,true));
    assert.equal(await state.countDocuments(),0);
    assert.equal(await entries.countDocuments({scope}),0);
    const restored=(await read()).catalog;
    assert.deepEqual(json(restored),json({...next,revision:3}));
    await store.transaction(s=>store.migrate(s,true));
    // Legacy full writes still work while the full representation fits.
    const legacyWrite=await call("POST",{key:adminKey,body:{version:1,revision:restored.revision,items:restored.items,featuredIds:[]}});
    assert.equal(legacyWrite.status,200);
    assert.deepEqual(legacyWrite.data.driveEdits,json(restored.driveEdits));
    assert.deepEqual(legacyWrite.data.shelfOrder,restored.shelfOrder);
    // Two admins on same revision: exactly one may commit.
    const base=(await read()).catalog;
    const a=catalogDelta(base,{...base,hiddenShelves:[]});
    const b=catalogDelta(base,{...base,shelfOrder:["recentes"]});
    const concurrent=await Promise.allSettled([mutate(a),mutate(b)]);
    assert.equal(concurrent.filter(v=>v.status==="fulfilled").length,1);
    assert.equal(concurrent.find(v=>v.status==="rejected").reason.status,409);
    let current=(await read()).catalog;
    const duplicate=item(1000);duplicate.stream=current.items[0].stream;
    await assert.rejects(mutate(catalogDelta(current,{...current,items:[...current.items,duplicate]})),/fonte já/);
    assert.equal((await read()).catalog.revision,current.revision);
    const episode=current.items.find(x=>x.seriesId);
    const duplicateEpisode={...episode,id:"shared-new-episode",stream:"https://example.invalid/new-episode.mp4"};
    await assert.rejects(mutate(catalogDelta(current,{...current,items:[...current.items,duplicateEpisode]})),/Episódio duplicado/);
    assert.equal((await read()).catalog.revision,current.revision);
    // Grow above both the 3 MiB HTTP and 16 MiB BSON ceilings using bounded deltas.
    const started=performance.now();
    for(let from=1000;from<10000;from+=500){
      const after=parseSharedCatalog({...current,items:[...current.items,...fixture(500,from)]});
      const patch=catalogDelta(current,after);
      assert.ok(Buffer.byteLength(JSON.stringify(patch))<sharedCatalogMaxBytes);
      const ack=await mutate(patch);
      current={...after,revision:ack.revision};
    }
    assert.equal(await entries.countDocuments({scope,group:"items"}),10000);
    assert.ok(BSON.calculateObjectSize(current)>16*1024*1024);
    const searchStart=performance.now();
    const lastSearch=await call("GET",{modern:true,search:"conteudo ficticio 9999"});
    assert.equal(lastSearch.status,200);
    assert.ok(lastSearch.data.items.some(i=>i.id==="shared-fixture-9999"));
    assert.ok(lastSearch.data.items.length<=48);
    console.log(label+" Discovery 10k: "+Math.round(performance.now()-searchStart)+" ms, "+Buffer.byteLength(JSON.stringify(lastSearch.data))+" bytes");
    const full=await pages(true);
    assert.deepEqual(json(full.items),json(current.items));
    assert.deepEqual(full.edits.map(v=>v.key),[driveEdit.key]);
    assert.equal((await call("GET")).status,413);
    assert.equal((await call("POST",{key:adminKey,body:{version:1,revision:current.revision,items:[]}})).status,413);
    await assert.rejects(store.transaction(s=>store.rollback(s,true)),/Rollback sem perda/);
    assert.equal(await entries.countDocuments({scope,group:"items"}),10000);
    // Community approval uses same source dedup, revision and transaction. Make room first.
    const trimmed=parseSharedCatalog({...current,items:current.items.slice(0,-1)});
    const ack=await mutate(catalogDelta(current,trimmed));
    current={...trimmed,revision:ack.revision};
    const draft={kind:"Filme",title:"Contribuição fictícia",url:"https://example.invalid/contribuicao.mp4",original:"",seriesTitle:"",season:1,episode:0,image:"https://example.invalid/cover.jpg",genre:"Drama",description:"Fixture"};
    await store.transaction(async s=>{
      const prior=await store.read(s);
      const next=publishDraft(prior.catalog,draft,false);
      await store.save(s,prior,next);
      await db.collection("fixture_submissions").insertOne({status:"Aprovado"},{session:s});
    });
    assert.equal((await read()).catalog.items[0].title,draft.title);
    const beforeFailure=(await read()).catalog;
    await assert.rejects(store.transaction(async s=>{
      const prior=await store.read(s);
      const changed={...prior.catalog,revision:prior.catalog.revision+1,items:prior.catalog.items.slice(1)};
      await store.save(s,prior,changed);
      throw Error("simulated submission failure");
    }),/simulated submission failure/);
    assert.equal((await read()).catalog.revision,beforeFailure.revision);
    assert.equal((await read()).catalog.items[0].id,beforeFailure.items[0].id);
    assert.equal(await db.collection("fixture_submissions").countDocuments(),1);
    assert.throws(()=>publishDraft({...current,items:[{...item(10000),stream:draft.url},...current.items]},draft,false),/já está publicada/);
    console.log(label+" 10k: "+full.requests+" pages, max "+full.maxBytes+" bytes; grow+read+checks "+Math.round(performance.now()-started)+" ms");
  }finally{
    for(const k of ["VELYON_MONGODB_URI","VELYON_CATALOG_ADMIN_KEY","VELYON_DRIVE_PUBLIC"])
      if(oldEnv[k]===undefined)delete process.env[k];else process.env[k]=oldEnv[k];
    await db.dropDatabase();await client.close();
  }
}
test("Repository contract with transactional memory double: migration, paging, delta, conflict, rollback and 10k",{timeout:180000},async()=>{
  const {client,db}=memoryDatabase();
  await repositoryContract(client,db,"Simulated Mongo");
});
test("Mongo replica set: same contract plus actual database indexes and transactions",{skip:!uri,timeout:180000},async()=>{
  // Only a dedicated loopback replica set is accepted. Never use Atlas or app credentials here.
  assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\//);
  const parsed=new URL(uri);
  assert.equal(parsed.hostname,"127.0.0.1");
  assert.ok(!parsed.username&&!parsed.password&&!parsed.searchParams.has("proxyHost"));
  assert.equal(parsed.searchParams.get("directConnection"),"true");
  assert.equal(parsed.searchParams.get("replicaSet"),"velyon_fixture");
  const client=new MongoClient(uri,{ignoreUndefined:true,serverSelectionTimeoutMS:10000});
  const db=client.db("velyon_catalog_v2_test_"+randomUUID().replaceAll("-",""));
  await repositoryContract(client,db,"MongoDB");
});
