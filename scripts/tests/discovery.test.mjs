import {test} from "node:test";
import assert from "node:assert/strict";
import {discover} from "../../src/discovery.ts";

test("agrupa séries, exclui obras conhecidas e não mistura canais e demonstrações", () => {
  const episode = (seriesId, episode) => ({seriesId, episode, id: seriesId+episode, kind:"Série", genre:"Drama"});
  const items = [episode("a",1),episode("a",2),episode("b",2),episode("b",1),
    {...episode("c",1),kind:"Canal"}, {...episode("d",1),demo:true}];
  assert.deepEqual(discover(items,[],[],2026).recommended,[]);
  assert.deepEqual(discover(items,[],["a2"],2026).recommended.map(item=>item.id),["b1"]);
  assert.deepEqual(discover(items,["a2"],["b1"],2026).recommended,[]);
});

import { buildHome } from "../../src/homeShelves.ts";
import { parseSharedCatalog } from "../../src/sharedCatalog.ts";

test("575 vídeos geram até 20 obras por fileira e não repetem episódios", () => {
  const catalog = Array.from({length:575}, (_,id) => ({
    id: String(id), seriesId:"serie-"+Math.floor(id/5), episode:id%5+1, season:1,
    title:"Episódio", kind:"Série", genre:"Drama", addedAt:id, durationMinutes:20,
  }));
  const { shelves } = buildHome(catalog, [], [], [], null);
  assert.deepEqual(shelves.map(s=>s.id),["recentes","series"]);
  for (const shelf of shelves) {
    assert.equal(shelf.items.length,20);
    assert.equal(new Set(shelf.items.map(i=>i.seriesId)).size,20);
  }
  assert.equal(shelves[0].items[0].seriesId,"serie-114");
  assert.equal(shelves[0].items[0].episode,1);
});

test("oculta prateleiras pequenas e valida ordem, visibilidade e filmes em português", () => {
  const catalog = Array.from({length:5},(_,id)=>({id:String(id),kind:"Filme",genre:"Drama",
    audioLanguages:id<3?["pt-BR"]:["en"],durationMinutes:id<2?39:40}));
  const config = {version:1,revision:0,items:[],shelfOrder:["filmes","recentes"]};
  const build = options => buildHome(catalog,[],[],[],parseSharedCatalog({...config,...options})).shelves;
  assert.deepEqual(build({}).map(s=>s.id),["filmes","recentes"]);
  assert.equal(build({})[0].items.length,3);
  assert.deepEqual(build({hiddenShelves:["Filmes em destaque"]}).map(s=>s.id),["recentes"]);
  assert.throws(()=>build({shelfOrder:["series","series"]}));
  assert.throws(()=>build({shelfOrder:["inexistente"]}));
});

import {rankSearch} from "../../src/discoverySearch.ts";
import {cleanInterests,relatedWorks,rankKidsDiscovery} from "../../src/discovery.ts";
const film=(id,title,genre="Aventura",extra={})=>({id,title,kind:"Filme",genre,description:"",...extra});
test("Discovery ordena título exato, tolera erros e acentos, sinônimos, ano e títulos alternativos",()=>{
  const items=[film("a","Aventura"),film("b","Aventuras na floresta"),film("c","O jardim","Animação",{year:2024,alternateTitles:["The Secret Garden"]}),film("d","O jardim","Drama",{year:1999})];
  assert.equal(rankSearch(items,"aventrua")[0].item.id,"a");
  assert.equal(rankSearch(items,"aventura")[0].item.id,"a");
  assert.deepEqual(rankSearch(items,"desenho 2024").map(h=>h.item.id),["c"]);
  assert.deepEqual(rankSearch(items,"animacao").map(h=>h.item.id),["c"]);
  assert.deepEqual(rankSearch(items,"secret garden").map(h=>h.item.id),["c"]);
  assert.deepEqual(rankSearch(items,"jardim 1999").map(h=>h.item.id),["d"]);
  assert.deepEqual(rankSearch(items,"jardim","Anime"),[]);
});
test("Discovery agrupa episódios mas encontra um episódio específico",()=>{
  const ep=n=>({...film("ep"+n,"Episódio "+n,"Drama"),kind:"Série",seriesId:"shared-series-a",seriesTitle:"Estrelas",season:1,episode:n});
  assert.deepEqual(rankSearch([ep(2),ep(1)],"estrelas").map(h=>h.item.id),["ep1"]);
  assert.deepEqual(rankSearch([ep(2),ep(1)],"estrelas s01e02").map(h=>h.item.id),["ep2"]);
});
test("preferências isoladas por entrada, relacionados e faixa Kids somente sobre aprovados",()=>{
  const items=[film("a","Oceano","Natureza"),film("b","Montanhas","Natureza",{addedAt:10}),film("c","A cidade","Drama",{addedAt:11})];
  assert.deepEqual(cleanInterests(["Natureza","natureza",null]),["natureza"]);
  assert.deepEqual(discover(items,[],["a"],[]).recommended.map(i=>i.id),["b"]);
  assert.deepEqual(discover(items,[],[],["drama"]).recommended.map(i=>i.id),["c"]);
  assert.deepEqual(discover(items,[],[],[]).recommended,[]);
  assert.deepEqual(relatedWorks(items[0],items).map(i=>i.id),["b"]);
  const approved=[film("space","Experimento ciência"),film("colors","Primeiras palavras e cores")];
  assert.deepEqual(rankKidsDiscovery(approved,0).map(i=>i.id),["colors","space"]);
  assert.deepEqual(rankKidsDiscovery(approved,3).map(i=>i.id),["space","colors"]);
});
test("Discovery encontra último título em 10.000 conteúdos fictícios",()=>{
  const items=Array.from({length:10000},(_,i)=>film("f"+i,"Conteúdo fictício "+i,"Drama"));
  const start=performance.now();
  assert.equal(rankSearch(items,"conteudo ficticio 9999")[0].item.id,"f9999");
  console.log("Busca local 10 mil: "+Math.round(performance.now()-start)+" ms");
});
