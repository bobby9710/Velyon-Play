import {test} from "node:test";
import assert from "node:assert/strict";
import {auditCatalog,buildBatch,maxBatch} from "../../src/admin/adminCatalog.ts";
import {catalogDelta,applyCatalogDelta} from "../../src/catalogProtocol.ts";
import {parseSharedCatalog} from "../../src/sharedCatalog.ts";
const film=(i,extra={})=>({id:"shared-pro-"+i,title:"Obra "+i,kind:"Filme",genre:"Drama",year:2024,
  description:"Sinopse fictícia para o teste.",license:"Fixture",image:"https://example.invalid/art/"+i+".jpg",
  stream:"https://example.invalid/video/"+i+".mp4",sourcePage:"https://example.invalid/video/"+i+".mp4",
  audioLanguages:["en"],subtitleLanguages:["en"],durationMinutes:90,addedAt:i,...extra});
test("diagnóstico: dados ausentes, fontes repetidas, possíveis homônimos e intervalos; sem alterar catálogo",()=>{
  const items=[film(1,{title:"Órbita",year:undefined,audioLanguages:[],durationMinutes:undefined,description:"Sem sinopse",image:"https://example.invalid/placeholder.jpg"}),
    film(2,{title:"Orbita",year:undefined,stream:"https://example.invalid/video/1.mp4"}),
    film(3,{title:"Órbita",year:2024,description:"Uma viagem.\nInscreva-se"}),
    film(4,{kind:"Série",seriesId:"shared-series-a",seriesTitle:"Série",season:1,episode:1}),
    film(5,{kind:"Série",seriesId:"shared-series-a",seriesTitle:"Série",season:1,episode:3})];
  const input=JSON.stringify(items),audit=auditCatalog(items);
  assert.deepEqual(audit.counts,{year:2,audio:1,duration:1,synopsis:1,promotion:1,artwork:1,duplicate:2,source:2,gap:2});
  assert.equal(audit.works,4);
  assert.equal(audit.review,5);
  assert.equal(JSON.stringify(items),input);
});
test("lote mantém fontes, aprovações Kids, outros idiomas, metadados e prateleiras; delta altera só os selecionados",()=>{
  const catalog=parseSharedCatalog({version:1,revision:7,items:[film(1,{kidsApproved:true,metadataSources:["TMDB"],alternateTitles:["Test"]}),film(2),film(3)],featuredIds:["shared-pro-1"],hiddenShelves:["Música"],shelfOrder:["series","recentes"]});
  const {next,changes}=buildBatch(catalog.items,["shared-pro-1","shared-pro-2"],{genre:"Aventura",year:2025,audio:"pt-BR",subtitlesPt:true});
  assert.equal(changes.length,2);
  assert.deepEqual(next[0],{...catalog.items[0],genre:"Aventura",year:2025,audioLanguages:["en","pt-BR"],subtitleLanguages:["en","pt-BR"]});
  assert.equal(next[2],catalog.items[2]);
  const after=parseSharedCatalog({...catalog,items:next}),delta=catalogDelta(catalog,after);
  assert.equal(delta.items.upsert.length,2);
  assert.deepEqual(delta.items.remove,[]);
  assert.deepEqual(delta.driveEdits.upsert,[]);
  assert.deepEqual(applyCatalogDelta(catalog,JSON.parse(JSON.stringify(delta))),after);
  assert.equal(buildBatch(next,["shared-pro-1"],{audio:"pt-BR"}).changes.length,0);
  assert.deepEqual(buildBatch(next,["shared-pro-1"],{subtitlesPt:false}).next[0].subtitleLanguages,["en"]);
});
test("lote rejeita seleção inválida, dados desatualizados, fontes e aprovações Kids",()=>{
  const items=[film(1),film(2,{genre:"Shorts"}),film(3,{driveId:"drive-fixture"})];
  for(const [ids,patch] of [[[],{year:2025}],[["shared-pro-1","shared-pro-1"],{year:2025}],[["shared-missing"],{year:2025}],
    [["shared-pro-1"],{year:1800}],[["shared-pro-1"],{audio:"bad"}],[["shared-pro-1"],{kidsApproved:true}],[["shared-pro-1"],{stream:"https://example.invalid"}],
    [["shared-pro-1"],{genre:"Shorts"}],[["shared-pro-2"],{year:2025}],[["shared-pro-3"],{year:2025}],[["shared-pro-1"],{}]])
    assert.throws(()=>buildBatch(items,ids,patch));
});
test("10.000 conteúdos fictícios: auditoria linear e delta limitado a 100 vídeos",()=>{
  const catalog=parseSharedCatalog({version:1,revision:12,items:Array.from({length:10000},(_,i)=>film(i))});
  const start=performance.now(),audit=auditCatalog(catalog.items);
  assert.equal(audit.rows.length,10000);
  assert.equal(audit.review,0);
  const ids=catalog.items.slice(-100).map(i=>i.id),result=buildBatch(catalog.items,ids,{year:2025});
  const delta=catalogDelta(catalog,{...catalog,items:result.next});
  assert.equal(delta.items.upsert.length,100);
  assert.equal(delta.items.remove.length,0);
  assert.ok(Buffer.byteLength(JSON.stringify(delta))<100*1024);
  assert.throws(()=>buildBatch(catalog.items,catalog.items.slice(0,maxBatch+1).map(i=>i.id),{year:2025}));
  console.log("Admin Pro 10k fictícios: "+Math.round(performance.now()-start)+" ms, delta "+Buffer.byteLength(JSON.stringify(delta))+" bytes");
});
