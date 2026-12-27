import test from "node:test";
import assert from "node:assert/strict";
import {liveIdentity} from "../../src/liveIdentity.ts";
import {mergeCatalogs} from "../../src/mergeCatalogs.ts";
import {parseIPTV} from "../../src/iptv.ts";
import {sourcesFor,sourceWorked,sourceFailed,resetLiveSource} from "../../src/sources.ts";
import {rememberedLiveSource,rememberLiveSource} from "../../src/sourcePreference.ts";
const card=(id,epgId,stream)=>({id,epgId,stream,kind:"Canal",title:"Canal Teste",description:"",genre:"Regional",image:""});
test("unifies technical quality IDs but never regional variants",()=>{
 const primary=card("keep-id","Canal.br@SD","https://first.test/live.m3u8"), hd=card("other","Canal.br@HD","https://second.test/live.m3u8"), regional=card("regional","Canal.br@RS","https://region.test/live.m3u8");
 const merged=mergeCatalogs([[primary],[hd,regional]]);
 assert.equal(merged.length,2);assert.equal(merged[0].id,"keep-id");assert.deepEqual(merged[0].sources,[hd.stream]);assert.equal(liveIdentity(regional.epgId),"canal.br@rs");
});
test("IPTV parser merges quality suffixes without merging separate feeds",()=>{
 const input="#EXTM3U\n#EXTINF:-1 tvg-id=\"Canal.br@HD\",Canal\nhttps://first.test/a.m3u8\n#EXTINF:-1 tvg-id=\"Canal.br@SD\",Canal\nhttps://second.test/b.m3u8\n#EXTINF:-1 tvg-id=\"Canal.br@RS\",Canal\nhttps://third.test/c.m3u8";
 const list=parseIPTV(input);assert.equal(list.length,2);assert.deepEqual(list[0].sources,["https://second.test/b.m3u8"]);
});
test("source order prefers different hosts, excludes invalid or credential URLs, remembers actual success",()=>{
 const data=new Map();globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const i={...card("multi","Canal.br","https://a.test/live.m3u8"),sources:["https://a.test/alt.m3u8","https://b.test/live.m3u8","https://user:secret@c.test/live.m3u8","https://","http://bad.test"]};
 assert.deepEqual(sourcesFor(i,"web"),[i.stream,i.sources[1],i.sources[0]]);
 sourceWorked(i.id,"web",i.sources[1],true);assert.equal(sourcesFor(i,"web")[0],i.sources[1]);assert.equal(rememberedLiveSource("web:multi",i.sources),i.sources[1]);
 sourceFailed(i.id,"web",i.sources[1]);assert.equal(sourcesFor(i,"web")[0],i.stream);
 rememberLiveSource("web:multi",i.sources[1]);assert.equal(rememberedLiveSource("web:multi",i.sources,Date.now()+8*86400000),undefined);
 resetLiveSource(i.id);assert.equal(rememberedLiveSource("web:multi",i.sources),undefined);
 delete globalThis.localStorage;
});
test("revisiting a live channel deprioritizes recently failed sources, but never discards any",()=>{
 const item={...card("cooldown","Canal.br","https://a.test/live.m3u8"),sources:["https://b.test/live.m3u8","https://c.test/live.m3u8"]};
 sourceFailed(item.id,"web",item.stream);
 assert.deepEqual(sourcesFor(item,"web"),[...item.sources,item.stream]);
 assert.equal(sourcesFor(item,"android")[0],item.stream);
 sourceFailed(item.id,"web",item.sources[0]);sourceFailed(item.id,"web",item.sources[1]);
 assert.deepEqual(new Set(sourcesFor(item,"web")),new Set([item.stream,...item.sources]));
 resetLiveSource(item.id);assert.equal(sourcesFor(item,"web")[0],item.stream);
});

import {replaceLivePriorities,validateLivePriorities,editLivePriority} from "../../src/sharedLivePriority.ts";
import {sourceKey} from "../../src/sourcePreference.ts";
test("shared priority uses current members only and never defeats recent failure",()=>{
 const item={...card("shared-priority","Canal.br@HD","https://a.test/live"),sources:["https://b.test/live"]};
 try{
  replaceLivePriorities({revision:1,rows:[{channel:"canal.br",sourceId:sourceKey(item.sources[0])}]});
  assert.equal(sourcesFor(item,"web")[0],item.sources[0]);
  sourceFailed(item.id,"web",item.sources[0]); assert.equal(sourcesFor(item,"web")[0],item.stream);
  resetLiveSource(item.id);
  assert.equal(sourcesFor({...item,sources:[]},"web")[0],item.stream);
  assert.throws(()=>validateLivePriorities({revision:1,rows:[{channel:"https://private",sourceId:"abc"}]}));
  assert.throws(()=>validateLivePriorities({revision:1,rows:[{channel:"canal.br",sourceId:"abc"},{channel:"canal.br",sourceId:"def"}]}));
  assert.deepEqual(editLivePriority({revision:1,rows:[{channel:"canal.br",sourceId:"abc"}]},"canal.br"),{revision:1,rows:[]});
 }finally{replaceLivePriorities({revision:0,rows:[]});resetLiveSource(item.id)}
});
