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
