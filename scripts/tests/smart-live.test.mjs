import test from "node:test";
import assert from "node:assert/strict";
import {selectedLiveItems,directSelectedItem} from "../../src/selectedLive.ts";
const stations=selectedLiveItems();
for(const item of stations)test("Smart Live route: "+item.title,()=>{
 const direct=directSelectedItem(item);
 if(item.selectedLiveId==="tv-brasil-int"){
  assert.equal(direct.stream,"https://tvbrasilinternacional-stream.ebc.com.br/index.m3u8");
  assert.equal(direct.id,item.id);
  assert.equal(direct.selectedLiveId,item.selectedLiveId);
  assert.deepEqual(direct.sources,[]);
 }else assert.equal(direct,undefined);
 assert.equal(directSelectedItem(item,true),undefined);
 assert.equal(item.stream,undefined);
});
test("No arbitrary direct stream supplied by catalog is trusted",()=>{
 assert.equal(directSelectedItem({...stations[0],stream:"https://example.test/live.m3u8"}),undefined);
});
