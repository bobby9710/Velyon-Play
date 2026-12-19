import assert from "node:assert/strict";
import {test} from "node:test";
import {loadSharedCatalog,saveSharedCatalog} from "../../src/catalogClient.ts";
import {parseSharedCatalog} from "../../src/sharedCatalog.ts";
const item=(n)=>({id:"shared-"+n,title:"Teste "+n,kind:"Filme",genre:"Drama",description:"Teste",image:"https://example.invalid/capa.jpg",
  stream:"https://example.invalid/"+n+".mp4",sourcePage:"https://example.invalid/"+n+".mp4",license:"Fixture",kidsApproved:n===1});
const legacy=parseSharedCatalog({version:1,revision:5,items:[item(1),item(2)],featuredIds:["shared-2"]});
const page=(revision,items,nextCursor,settings={featuredIds:["shared-2"]})=>({format:2,version:1,revision,items,settings,nextCursor});
test("modern transport reassembles full catalog before rendering, preserves feature IDs on later pages",async t=>{
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    calls.push({url,options});
    return Response.json(url.includes("cursor")?page(5,[item(2)],null):page(5,[item(1)],"next"));
  });
  const result=await loadSharedCatalog({key:"fixture"});
  assert.equal(result.modern,true);
  assert.deepEqual(result.catalog,legacy);
  assert.equal(calls.length,2);
  assert.ok(calls.every(c=>c.options.headers.Accept==="application/json; velyon-catalog=2"&&c.options.headers.Authorization==="Bearer fixture"));
});
test("mixed revisions restart once and never publish a partial catalog",async t=>{
  let calls=0;
  const responses=[page(5,[item(1)],"stale"),{error:"changed"},page(6,[item(3)],"fresh"),page(6,[item(2)],null)];
  t.mock.method(globalThis,"fetch",async()=>{const i=calls++;return Response.json(responses[i],{status:i===1?409:200})});
  const result=await loadSharedCatalog();
  assert.equal(result.catalog.revision,6);
  assert.deepEqual(result.catalog.items.map(i=>i.id),["shared-3","shared-2"]);
});
test("legacy negotiation and full POST fallback; v2 writes only the changed item",async t=>{
  let observed;
  t.mock.method(globalThis,"fetch",async(_url,options)=>{
    if(!options.body)return Response.json(legacy);
    observed=JSON.parse(options.body);
    return Response.json(observed.format===2?{format:2,revision:6}:{...observed,revision:6});
  });
  const loaded=await loadSharedCatalog({key:"fixture"});
  assert.equal(loaded.modern,false);
  const next=parseSharedCatalog({...legacy,items:[{...legacy.items[0],kidsApproved:false},legacy.items[1]]});
  assert.equal((await saveSharedCatalog({key:"fixture"},legacy,next,false)).revision,6);
  assert.equal(observed.items.length,2);
  assert.equal((await saveSharedCatalog({key:"fixture"},legacy,next,true)).revision,6);
  assert.equal(observed.items.upsert.length,1);
  assert.equal(observed.items.upsert[0].kidsApproved,false);
  assert.deepEqual(observed.items.remove,[]);
});

test("adult preview arrives before second page; no partial write model",async t=>{
  let calls=0, preview;
  t.mock.method(globalThis,"fetch",async()=>{
    calls++;
    if(calls===2)assert.deepEqual(preview.items.map(i=>i.id),["shared-1"]);
    return Response.json(calls===1?page(5,[item(1)],"next"):page(5,[item(2)],null));
  });
  const loaded=await loadSharedCatalog({onPreview:c=>preview=c});
  assert.deepEqual(loaded.catalog,legacy);
  assert.equal(loaded.catalog.featuredIds[0],"shared-2");
  assert.deepEqual(preview.featuredIds,[]);
});

test("public cache revalidates first page, bypasses admin and changed revisions",async t=>{
  let calls=0,revision=50;
  t.mock.method(globalThis,"fetch",async url=>{
    calls++;
    return Response.json(url.includes("cursor")?page(revision,[item(2)],null):page(revision,[item(1)],"next"));
  });
  const first=await loadSharedCatalog({cachePublic:true});
  assert.equal(calls,2);
  assert.equal((await loadSharedCatalog({cachePublic:true})).catalog,first.catalog);
  assert.equal(calls,3);
  await loadSharedCatalog({key:"fixture",cachePublic:true});assert.equal(calls,5);
  await loadSharedCatalog();assert.equal(calls,7);
  revision++;
  const fresh=await loadSharedCatalog({cachePublic:true});assert.equal(calls,9);
  assert.equal(fresh.catalog.revision,51);
});

test("preview clears on revision conflict and complete model preserves only new revision",async t=>{
  let calls=0;const seen=[];
  const responses=[page(5,[item(1)],"old"),page(6,[item(2)],null),page(6,[item(3)],"new"),page(6,[item(2)],null)];
  t.mock.method(globalThis,"fetch",async()=>Response.json(responses[calls++]));
  const result=await loadSharedCatalog({onPreview:c=>seen.push(c?.revision??null)});
  assert.deepEqual(seen,[5,null,6]);assert.deepEqual(result.catalog.items.map(i=>i.id),["shared-3","shared-2"]);
});

test("private Drive payload is never cached even if requested",async t=>{
  let calls=0;
  t.mock.method(globalThis,"fetch",async()=>{calls++;return Response.json({...page(60,[item(1)],null),driveEdits:[]})});
  await loadSharedCatalog({cachePublic:true});await loadSharedCatalog({cachePublic:true});
  assert.equal(calls,2);
});

test("category negotiation keeps cursor scope and rejects mixed records",async t=>{
  const calls=[];
  t.mock.method(globalThis,"fetch",async url=>{
    calls.push(url);
    return Response.json({...page(70,[item(calls.length)],calls.length===1?"next":null),kind:"Filme",scopedQueries:true});
  });
  const result=await loadSharedCatalog({kind:"Filme"});
  assert.equal(result.catalog.items.length,2);
  assert.ok(calls.every(url=>new URL(url,"https://fixture.invalid").searchParams.get("kind")==="Filme"));
  await assert.rejects(saveSharedCatalog({kind:"Filme"},result.catalog,result.catalog,true),/categoria/);
});
test("session cache is revalidated and does not store private Drive",async t=>{
  const data=new Map();
  const old=globalThis.sessionStorage;
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
  t.after(()=>Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:old}));
  let calls=0,revision=80,privateDrive=false;
  t.mock.method(globalThis,"fetch",async url=>{
    calls++;
    return Response.json({...page(revision,[item(url.includes("cursor")?2:1)],url.includes("cursor")?null:"next"),...(privateDrive&&{driveEdits:[]})});
  });
  await loadSharedCatalog({cachePublic:true});
  assert.equal(data.size,1);assert.equal(calls,2);
  await loadSharedCatalog({cachePublic:true});assert.equal(calls,3);
  privateDrive=true;revision++;
  await loadSharedCatalog({cachePublic:true});assert.equal(calls,5);
  assert.ok(![...data.values()].some(s=>s.includes('"driveEdits"')));
});
