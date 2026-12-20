import test from "node:test";
import assert from "node:assert/strict";
import {inspectCatalog,playbackAlerts,validateProbeIds,youtubeCandidates,validateManifest,validateCatalogPage} from "../../src/guardian.ts";
import {probeYoutube} from "../guardian-probe.ts";
import {checkAvailability} from "../guardian-health.mjs";
import handler from "../../api/guardian.ts";
const id="abcdefghijk",second="abcdefghij2";
const film=(i)=>({id:"shared-"+i,title:"Filme "+i,kind:"Filme",genre:"Drama",description:"Sinopse",license:"Teste",image:"https://example.test/img.jpg",sourcePage:"https://example.test/"+i,stream:"https://example.test/"+i+".mp4",kidsApproved:i===0});
const snapshot={version:1,revision:3,items:[film(0)]};
const manifest={version:"0.2.32",files:[{path:"index.html"},{path:"assets/index-123.js"}]};
test("Guardian validates 10,000 items without mutations, preserves Kids and identifies duplicate sources",()=>{
  const catalog={...snapshot,items:Array.from({length:10000},(_,i)=>film(i))};
  catalog.items[9999].stream=catalog.items[0].stream;
  const before=JSON.stringify(catalog);const start=performance.now();
  const result=inspectCatalog(catalog);
  assert.equal(result.total,10000);assert.equal(result.kids,1);assert.equal(result.valid,true);assert.equal(result.repeatedSources,1);
  assert.equal(JSON.stringify(catalog),before);assert.ok(performance.now()-start<5000);
});
test("Guardian distinguishes structural errors and dangling highlights",()=>{
  const invalid={...snapshot,items:[film(0),film(0),{...film(2),stream:"http://bad.example"}],featuredIds:["shared-absent"]};
  const result=inspectCatalog(invalid);assert.equal(result.repeatedIds,1);assert.equal(result.invalidLinks,1);assert.equal(result.missingFeatured,1);assert.equal(result.valid,false);assert.equal(result.attention,true);
});
test("playback alerts order by failure, exclude healthy samples, and cap displayed results",()=>{
  const rows=[{source:"a",starts:8,failures:0,stalls:0},{source:"b",starts:0,failures:1,stalls:0},{source:"c",starts:2,failures:3,stalls:1}];
  assert.deepEqual(playbackAlerts(rows).map(r=>[r.source,r.state]),[["c","unavailable"],["b","attention"]]);
  assert.equal(playbackAlerts(Array.from({length:30},(_,i)=>({...rows[1],source:String(i)}))).length,20);
});
test("probe validates IDs; rejects URLs, duplicates, redirects and oversized batches",async()=>{
  for(const bad of [[],["https://example.test"],[id,id],Array.from({length:9},(_,i)=>"abcdefghij"+i),["../private!"]])assert.throws(()=>validateProbeIds(bad));
  const outcomes=await probeYoutube([id,second],async(url,options)=>{
    assert.equal(url.origin,"https://www.youtube.com");assert.equal(url.pathname,"/oembed");
    assert.equal(options.redirect,"error");assert.ok(options.signal);
    return url.searchParams.get("url").endsWith(id)?Response.json({provider_name:"YouTube",type:"video"}):new Response(null,{status:404});
  });
  assert.deepEqual(outcomes.map(x=>x.state),["ok","unavailable"]);
  assert.equal((await probeYoutube([id],async()=>Response.json({})))[0].state,"unknown");
  assert.equal((await probeYoutube([id],async()=>Response.json({payload:"x".repeat(33000)})))[0].state,"unknown");
  assert.equal((await probeYoutube([id],async()=>new Response(null,{status:403})))[0].state,"attention");
  assert.equal((await probeYoutube([id],async()=>new Response(null,{status:429})))[0].state,"unknown");
  assert.equal((await probeYoutube([id],async()=>{throw Error("timeout")}))[0].state,"unknown");
  assert.equal(youtubeCandidates([{...film(1),youtubeId:id},{...film(2),youtubeId:id},film(3)]).length,1);
});
test("probe API refuses production, bad authorization, cross-origin and invalid payload",async()=>{
  const original={env:process.env.VERCEL_ENV,key:process.env.VELYON_CATALOG_ADMIN_KEY};
  const key="x".repeat(40);
  async function call(req){
    const r={code:200,setHeader(){},status(n){this.code=n;return this},json(){return this},end(){return this}};
    return (await handler(req,r)).code;
  }
  try{
    process.env.VELYON_CATALOG_ADMIN_KEY=key;process.env.VERCEL_ENV="production";
    const req={method:"POST",headers:{authorization:"Bearer "+key,origin:"https://preview.example",host:"preview.example"},body:{ids:[id]}};
    assert.equal(await call(req),404);
    process.env.VERCEL_ENV="preview";
    assert.equal(await call({...req,method:"GET"}),405);
    assert.equal(await call({...req,headers:{...req.headers,authorization:"Bearer wrong"}}),401);
    assert.equal(await call({...req,headers:{...req.headers,origin:"https://wrong.example"}}),403);
    assert.equal(await call({...req,body:{ids:["https://bad.example"]}}),400);
    assert.equal(await call({...req,body:{ids:[id],url:"https://bad.example"}}),400);
  }finally{
    for(const [name,value] of [["VERCEL_ENV",original.env],["VELYON_CATALOG_ADMIN_KEY",original.key]])if(value===undefined)delete process.env[name];else process.env[name]=value;
  }
});
test("availability confirms manifest and catalog revision, 503 and stale version accurately",async()=>{
  assert.equal(validateManifest(manifest,"0.2.32"),true);
  assert.throws(()=>validateManifest({version:"0.2.32",files:[]},"0.2.32"));
  assert.equal(validateCatalogPage(snapshot),3);
  assert.equal(validateCatalogPage({format:2,revision:4,items:[film(0)],settings:{},nextCursor:null}),4);
  assert.throws(()=>validateCatalogPage({format:2,revision:4,items:[],settings:{}}));
  const rows=await checkAvailability("0.2.32",async(url,opt)=>{
    assert.equal(opt.method,"GET");assert.equal(opt.redirect,"error");assert.ok(url.startsWith("https://velyon-play.vercel.app/"));
    return Response.json(url.endsWith(".json")?manifest:snapshot);
  });
  assert.deepEqual(rows.map(x=>x.state),["ok","ok"]);
  assert.deepEqual((await checkAvailability("0.2.31",async url=>url.endsWith(".json")?Response.json(manifest):new Response(null,{status:503}))).map(x=>x.state),["attention","unavailable"]);
});
