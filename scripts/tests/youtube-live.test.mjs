import test from "node:test";
import assert from "node:assert/strict";
import {selectedStations,selectedLiveItems,selectedStation} from "../../src/selectedLive.ts";
import {validLive,resolveCurrent,portugueseCaption} from "../youtube-live.ts";
const channel="UC"+"x".repeat(22),now=Date.parse("2026-12-20T14:00:00Z");
const make=(id="abcdefghijk",extras={})=>({id,snippet:{channelId:channel,liveBroadcastContent:"live",title:"Live atual"},status:{privacyStatus:"public",embeddable:true,madeForKids:true},liveStreamingDetails:{actualStartTime:"2026-12-20T13:00:00Z"},contentDetails:{},...extras});
test("43 selected sources, unique and adult animation never reaches Kids",()=>{
 assert.equal(selectedStations.length,43);assert.equal(new Set(selectedStations.map(s=>s.handle)).size,43);
 assert.ok(selectedLiveItems(true).some(i=>i.selectedLiveId==="bluey"));
 for(const id of ["rick-morty","gptv","zigalu","canal-uc","cnn"])assert.ok(!selectedLiveItems(true).some(i=>i.selectedLiveId===id));
});
test("only present public embedded live from exact channel, region BR and Kids flag",()=>{
 assert.ok(validLive(make(),channel,true,now));
 for(const v of [make("abcdefghijk",{snippet:{channelId:channel,liveBroadcastContent:"none"}}),make("abcdefghijk",{liveStreamingDetails:{actualStartTime:"2026-12-19",actualEndTime:"2026-12-20"}}),make("abcdefghijk",{status:{privacyStatus:"public",embeddable:false,madeForKids:true}}),make("abcdefghijk",{contentDetails:{regionRestriction:{blocked:["BR"]}}}),make("abcdefghijk",{status:{privacyStatus:"public",embeddable:true,madeForKids:false}})])assert.ok(!validLive(v,channel,true,now));
 assert.ok(!validLive(make(),"UC"+"z".repeat(22),false,now));
});
test("cached live ends and replacement is discovered; never return old recording",async()=>{
 let entry=null,searches=0,requests=[],phase=0;
 const cache={findOne:async()=>entry,replaceOne:async(_,v)=>{entry=v},updateOne:async(_,v)=>{entry={...entry,...v.$set}}};
 const budget={updateOne:async()=>{},findOneAndUpdate:async()=>({})};
 const request=async url=>{
  const path=url.pathname.split("/").pop();requests.push(path);
  if(path==="channels")return Response.json({items:[{id:channel,snippet:{title:"CNN"}}]});
  if(path==="search"){searches++;assert.equal(url.searchParams.get("eventType"),"live");return Response.json({items:[{id:{videoId:phase?"zyxwvutsrqp":"abcdefghijk"}}]});}
  assert.equal(path,"videos");
  return Response.json({items: url.searchParams.get("id")==="abcdefghijk"&&phase?[make("abcdefghijk",{liveStreamingDetails:{actualStartTime:"2026-12-20T13:00:00Z",actualEndTime:"2026-12-20T13:59:00Z"}})]:[make(url.searchParams.get("id"))]});
 };
 const station=selectedStation("cnn");
 assert.equal((await resolveCurrent(station,false,cache,budget,"test",request,now)).videoId,"abcdefghijk");
 assert.equal((await resolveCurrent(station,false,cache,budget,"test",request,now)).videoId,"abcdefghijk");
 assert.equal(searches,1);phase=1;
 assert.equal((await resolveCurrent(station,false,cache,budget,"test",request,now)).videoId,"zyxwvutsrqp");
 assert.equal(searches,2);
 assert.equal((await resolveCurrent(station,true,cache,budget,"test",request,now)).state,"offline");
});

test("sports stations use official public YouTube identities and stay out of Kids",()=>{
 const expected={"caze":"@CazeTV","goat":"@canalgoatbr","ge-tv":"@getv","espn-public":"@espnbrasil","tnt-sports-public":"@TNTSportsBR","nsports-public":"UCf9WJPpsh5BHDY-OeISgIqA"};
 for(const [id,handle] of Object.entries(expected)){
  const station=selectedStation(id);
  assert.equal(station.handle,handle);
  assert.equal(station.genre,"Esportes");
  assert.ok(!station.kids);
  assert.equal(selectedLiveItems().filter(i=>i.selectedLiveId===id).length,1);
  assert.ok(!selectedLiveItems(true).some(i=>i.selectedLiveId===id));
 }
 for(const id of ["espn-public","tnt-sports-public","nsports-public"])assert.match(selectedStation(id).title,/lives públicas/);
});


test("licensed entertainment stations resolve their exact channel identity without exposing them in Kids",()=>{
 const expected={
  "filmelier-paixao":["UC8Rp9cdiYFjG-l8aRRBNoew","Filmes"],
  "filmelier-esperanca":["UCMvVBK7AzvgnKaL_6xQISyw","Filmes"],
  "filmelier-vida-real":["UClV6H-y8_Pn-hJpQK1Mg3zQ","Filmes;Documentários"],
  "noverama":["UCTszm6wt7uLhkiPmvThkbAA","Séries"],
 };
 assert.equal(new Set(selectedStations.map(s=>s.id)).size,selectedStations.length);
 for(const [id,[handle,genre]] of Object.entries(expected)){
  const station=selectedStation(id);
  assert.equal(station.handle,handle);
  assert.match(handle,/^UC[\w-]{22}$/);
  assert.equal(station.genre,genre);
  assert.equal(station.kids,undefined);
  const item=selectedLiveItems().find(i=>i.selectedLiveId===id);
  assert.equal(item.sourcePage,"https://www.youtube.com/channel/"+handle);
  assert.equal(item.stream,undefined);
  assert.ok(!selectedLiveItems(true).some(i=>i.selectedLiveId===id));
 }
});


test("multilingual Pokémon TV only accepts explicitly Brazilian Portuguese live audio",()=>{
 const station=selectedStation("pokemon-tv-br");
 assert.equal(station.handle,"UC8wrbl5viYtQmRUgdFdf4ew");
 assert.equal(station.audioLanguage,"pt-BR");
 assert.equal(station.genre,"Animes");
 assert.ok(!selectedLiveItems(true).some(i=>i.selectedLiveId===station.id));
 for(const language of ["en","es","pt-PT","pt",undefined]){
  const v=make();v.snippet.defaultAudioLanguage=language;
  v.snippet.title="AO VIVO! Episódios completos";
  assert.ok(!validLive(v,channel,false,now,station.audioLanguage));
 }
 const v=make();v.snippet.defaultAudioLanguage="pt-BR";
 assert.ok(validLive(v,channel,false,now,station.audioLanguage));
});


test("fixed channel identities invalidate mismatched cached handles and reject wrong audio",async()=>{
 const station=selectedStation("pokemon-tv-br");
 let entry={_id:"pokemon-tv-br:general",channelId:"UC"+"z".repeat(22),channelUntil:now+10000,videoIds:["abcdefghijk"],hadLive:true};
 const cache={findOne:async()=>entry,updateOne:async(_,v)=>{entry={...entry,...v.$set}}};
 const budget={updateOne:async()=>{},findOneAndUpdate:async()=>({})};
 let lookups=0;
 const request=async url=>{
  const path=url.pathname.split("/").pop();
  if(path==="channels"){lookups++;assert.equal(url.searchParams.get("id"),station.handle);return Response.json({items:[{id:station.handle,snippet:{title:"Pokémon TV"}}]})}
  if(path==="search")return Response.json({items:[{id:{videoId:"abcdefghijk"}},{id:{videoId:"zyxwvutsrqp"}}]});
  const v1=make("abcdefghijk"),v2=make("zyxwvutsrqp");
  v1.snippet.channelId=v2.snippet.channelId=station.handle;
  v1.snippet.defaultAudioLanguage="en";v2.snippet.defaultAudioLanguage="pt-BR";
  return Response.json({items:[v1,v2]});
 };
 assert.equal((await resolveCurrent(station,false,cache,budget,"test",request,now)).videoId,"zyxwvutsrqp");
 assert.equal(lookups,1);
});


test("Japanese audio requires a serving manually supplied Portuguese caption track for that exact live",async()=>{
 const station=selectedStation("pokemon-tv-br");
 assert.equal(station.allowJapanesePortugueseCaptions,true);
 const track=(language,more={})=>({snippet:{videoId:"abcdefghijk",language,status:"serving",isDraft:false,trackKind:"standard",...more}});
 assert.equal(portugueseCaption([track("pt-BR")],"abcdefghijk"),"pt-BR");
 assert.equal(portugueseCaption([track("pt")],"abcdefghijk"),"pt");
 for(const t of [track("en"),track("pt-BR",{isDraft:true}),track("pt-BR",{status:"failed"}),track("pt-BR",{trackKind:"ASR"}),track("pt-BR",{videoId:"zyxwvutsrqp"})])assert.equal(portugueseCaption([t],"abcdefghijk"),undefined);
 let entry=null,mode="pt-BR",captionCalls=0;
 const cache={findOne:async()=>entry,updateOne:async(_,v)=>{entry={...entry,...v.$set}}};
 const budget={updateOne:async()=>{},findOneAndUpdate:async()=>({})};
 const request=async url=>{
  const path=url.pathname.split("/").pop();
  if(path==="channels")return Response.json({items:[{id:station.handle,snippet:{title:"Pokémon TV"}}]});
  if(path==="search")return Response.json({items:[{id:{videoId:"abcdefghijk"}}]});
  if(path==="captions"){captionCalls++;return Response.json({items:[track(mode)]})}
  const v=make();v.snippet.channelId=station.handle;v.snippet.defaultAudioLanguage="ja";v.contentDetails.caption="true";
  return Response.json({items:[v]});
 };
 const a=await resolveCurrent(station,false,cache,budget,"test",request,now);
 assert.equal(a.state,"live");assert.equal(a.subtitleLanguage,"pt-BR");
 assert.equal((await resolveCurrent(station,false,cache,budget,"test",request,now)).subtitleLanguage,"pt-BR");
 assert.equal(captionCalls,1);
 entry=null;mode="en";
 assert.equal((await resolveCurrent(station,false,cache,budget,"test",request,now)).state,"offline");
 assert.equal(selectedStation("nick").handle,"UCMryAHWeLf3TxDyDxSWs4AQ");
});
