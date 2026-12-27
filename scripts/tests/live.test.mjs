import {test} from "node:test";
import assert from "node:assert/strict";
import {statSync} from "node:fs";
import {officialStations,withOfficialChannels,channelCategory,channelCategories} from "../../src/officialLive.ts";
import {freshLive} from "../../src/liveHealth.ts";
const base={id:"existing",title:"TVE RS",kind:"Canal",genre:"News",epgId:"TVERS.br@HD",stream:"https://example.test/live.m3u8",sources:["https://example.test/alt.m3u8"],image:"",description:""};
test("official catalog admits only direct broadcaster streams and bundled logos, preserves existing IDs and alternate sources",()=>{
 const cnn={...base,id:"cnn",title:"CNN Brasil",epgId:"CNNBrasil.br@HD"};
 const result=withOfficialChannels([base,cnn],"/");
 assert.equal(result.length,officialStations.length+1);
 assert.deepEqual(result[0].sources,[base.stream,...base.sources]);
 assert.equal(result[0].id,"existing");
 assert.equal(result[0].officialLiveId,"tve-rs");
 assert.equal(result[1],cnn);
 assert.equal(result.filter(i=>i.officialLiveId).length,officialStations.length);
 assert.ok(officialStations.filter(s=>s.region==="RS").length>=2);
 for(const s of officialStations){
  const card=result.find(i=>i.officialLiveId===s.id);
  assert.match(card.stream,/^https:\/\/.*\.m3u8$/);
  assert.ok(statSync(new URL("../../public/assets/live/"+s.logo,import.meta.url)).size>0);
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

test("mixed schedules are represented in each relevant category without duplicate cards",()=>{
 const rs=withOfficialChannels([], "/");
 const rede=rs.find(i=>i.officialLiveId==="rede-brasil");
 for(const g of ["Filmes","Séries","Desenhos","Notícias"])assert.ok(channelCategories(rede).includes(g));
 assert.equal(new Set(rs.map(i=>i.id)).size,rs.length);
 assert.ok(!officialStations.find(s=>s.id==="rs-sports")?.region);
});

test("mixed genres from curated IPTV entries match each independent guide filter",()=>{
 assert.deepEqual(channelCategories({genre:"Filmes; Séries"}),["Filmes","Séries"]);
 assert.deepEqual(channelCategories({genre:"Filmes; Filmes"}),["Filmes"]);
});

test("ISTV alternate retains existing identity and primary, never creates a duplicate",()=>{
 const istv={...base,id:"iptv-istv",title:"ISTV",epgId:"ISTV.br@SD"};
 const alternative="https://video10.logicahost.com.br/redeistv/redeistv/playlist.m3u8";
 const output=withOfficialChannels([istv]);
 assert.equal(output.length,officialStations.length+1);
 assert.deepEqual(output[0],{...istv,sources:[...istv.sources,alternative]});
 assert.deepEqual(withOfficialChannels(output)[0],output[0]);
 assert.equal(withOfficialChannels([]).some(i=>i.epgId==="ISTV.br"),false);
 assert.deepEqual(withOfficialChannels([{...istv,stream:alternative}])[0].sources,istv.sources);
});

test("COM Brasil fallback uses canonical ID only and preserves unrelated regional feeds",()=>{
 const com={...base,id:"com",title:"COM Brasil",epgId:"COMBrasil.br@HD"};
 const regional={...com,id:"com-regional",epgId:"COMBrasil.br@RS"};
 const output=withOfficialChannels([com,regional]);
 assert.equal(output.length,officialStations.length+2);
 assert.deepEqual(output[0],{...com,sources:[...com.sources,"https://br5093.streamingdevideo.com.br/abc/abc/playlist.m3u8"]});
 assert.deepEqual(output[1],regional);
});
