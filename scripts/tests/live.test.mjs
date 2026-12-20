import {test} from "node:test";
import assert from "node:assert/strict";
import {statSync} from "node:fs";
import {officialStations,withOfficialChannels,channelCategory} from "../../src/officialLive.ts";
import {freshLive} from "../../src/liveHealth.ts";
const base={id:"existing",title:"TVE RS",kind:"Canal",genre:"News",epgId:"TVERS.br@HD",stream:"https://example.test/live.m3u8",sources:["https://example.test/alt.m3u8"],image:"",description:""};
test("official catalog admits only direct broadcaster streams and bundled logos, preserves existing IDs and alternate sources",()=>{
 const cnn={...base,id:"cnn",title:"CNN Brasil",epgId:"CNNBrasil.br@HD"};
 const result=withOfficialChannels([base,cnn],"/");
 assert.equal(result.length,6);
 assert.deepEqual(result[0].sources,[base.stream,...base.sources]);
 assert.equal(result[0].id,"existing");
 assert.equal(result[0].officialLiveId,"tve-rs");
 assert.equal(result[1],cnn);
 assert.equal(result.filter(i=>i.officialLiveId).length,5);
 assert.equal(officialStations.filter(s=>s.region==="RS").length,2);
 for(const s of officialStations){
  const card=result.find(i=>i.officialLiveId===s.id);
  assert.match(card.stream,/^https:\/\/.*\.m3u8$/);
  assert.ok(statSync(new URL("../../public/assets/live/"+s.logo,import.meta.url)).size>1000);
  assert.equal(card.image,"/assets/live/"+s.logo);
  assert.equal(card.youtubeId,undefined);
 }
 assert.equal(channelCategory("News"),"Notícias");
 assert.equal(channelCategory("Kids"),"Desenhos");
 assert.equal(channelCategory("Movies"),"Filmes");
 assert.equal(channelCategory("Especial"),"Especial");
});
test("recent observations expire",()=>{
 assert.equal(freshLive([{at:1},{at:1800002}],1800002).length,1);
});
