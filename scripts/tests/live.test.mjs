import {test} from "node:test";
import assert from "node:assert/strict";
import {officialStations,withOfficialChannels,channelCategory,parseLiveResolution} from "../../src/officialLive.ts";
import {resolveOfficialLive} from "../live-channels.ts";
import {freshLive} from "../../src/liveHealth.ts";
const cnn=officialStations.find(s=>s.id==="cnn-brasil"), id="abcdefghijk";
const base={id:"local",title:"CNN Brasil",kind:"Canal",genre:"News",epgId:"CNNBrasil.br@HD",stream:"https://example.test/live.m3u8",sources:["https://example.test/alt.m3u8"],image:"",description:""};
test("official catalog preserves existing sources and identities, categories and RS filters",()=>{
 const result=withOfficialChannels([base],"icon");
 assert.equal(result.length,8);
 assert.deepEqual(result[0].sources,base.sources);
 assert.equal(result[0].stream,base.stream);
 assert.equal(result[0].officialLiveId,"cnn-brasil");
 assert.equal(result.filter(i=>i.officialLiveId).length,8);
 assert.equal(result.filter(i=>officialStations.find(s=>s.id===i.officialLiveId)?.region==="RS").length,2);
 assert.equal(channelCategory("News"),"Notícias");
 assert.equal(channelCategory("Kids"),"Desenhos");
 assert.equal(channelCategory("Movies"),"Filmes");
 assert.equal(channelCategory("Especial"),"Especial");
});
const video={id,snippet:{channelId:cnn.channelId,liveBroadcastContent:"live"},status:{privacyStatus:"public",embeddable:true},liveStreamingDetails:{actualStartTime:"2026-12-20T00:00:00Z"},contentDetails:{}};
function mock(overrides={},owner=cnn.channelId){
 return async url=>{
  const u=new URL(url);
  if(u.pathname.endsWith("/channels"))return Response.json({items:[{id:cnn.channelId}]});
  if(u.pathname.endsWith("/search")){assert.equal(u.searchParams.get("eventType"),"live");assert.equal(u.searchParams.get("videoEmbeddable"),"true");return Response.json({items:[{id:{videoId:id},snippet:{channelId:owner,liveBroadcastContent:"live"}}]})}
  return Response.json({items:[{...video,...overrides}]});
 }
}
test("resolves only active public embeddable official live",async()=>{
 assert.equal((await resolveOfficialLive(cnn,"fake",mock())).videoId,id);
 for(const overrides of [{status:{privacyStatus:"public",embeddable:false}},{status:{privacyStatus:"private",embeddable:true}},{liveStreamingDetails:{actualStartTime:"start",actualEndTime:"end"}},{contentDetails:{regionRestriction:{blocked:["BR"]}}},{contentDetails:{regionRestriction:{allowed:["US"]}}},{snippet:{channelId:"wrong",liveBroadcastContent:"live"}},{snippet:{channelId:cnn.channelId,liveBroadcastContent:"none"}}])
 assert.equal((await resolveOfficialLive(cnn,"fake",mock(overrides))).state,"offline");
 assert.equal((await resolveOfficialLive(cnn,"fake",mock({},"wrong"))).state,"offline");
 assert.equal((await resolveOfficialLive({...cnn,channelId:undefined,handle:"cnn"},"fake",mock())).state,"available");
 await assert.rejects(resolveOfficialLive(cnn,"fake",async()=>new Response("",{status:503})));
});
test("malformed response and stale observations cannot report availability",()=>{
 assert.throws(()=>parseLiveResolution({state:"available",videoId:12345678901,checkedAt:1}));
 assert.throws(()=>parseLiveResolution({state:"available",videoId:"short",checkedAt:1}));
 assert.equal(freshLive([{at:1},{at:1800002}],1800002).length,1);
});
