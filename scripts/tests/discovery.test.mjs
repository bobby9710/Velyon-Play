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
