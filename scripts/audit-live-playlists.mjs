// Offline metadata audit. No playlist URL is dialled, trusted or published by this script.
import {readFileSync} from "node:fs";
import {liveIdentity} from "../src/liveIdentity.ts";
import {httpsUrl} from "../src/catalogValidation.ts";
const files=process.argv.slice(2);
if(!files.length){console.error("Usage: node scripts/audit-live-playlists.mjs global.m3u brazil.m3u [other.m3u]");process.exit(1)}
const counts=new Map(),stations=new Map();
for(const file of files){
 const text=readFileSync(file,"utf8");
 if(!text.trimStart().startsWith("#EXTM3U")){console.log(JSON.stringify({file,error:"Not an M3U playlist"}));continue}
 let info="",total=0,br=0,https=0,other=0;
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();if(line.startsWith("#EXTINF:")){info=line;continue}if(!line||line.startsWith("#")||!info)continue;
  total++;const id=info.match(/tvg-id="([^"]*)"/)?.[1];info="";
  if(!id||!/(?:\.br(?:@[^@]+)?|@(?:brazil|br))$/i.test(id))continue;
  br++;const url=httpsUrl(line);if(url)https++;else other++;
  const key=liveIdentity(id);const urls=stations.get(key)||new Set();if(url)urls.add(url);stations.set(key,urls);
 }
 counts.set(file,{total,br,https,other});
}
console.log(JSON.stringify({lists:Object.fromEntries(counts),brazilianIdentities:stations.size,withHttps:[...stations.values()].filter(s=>s.size).length,withMultipleHttps:[...stations.values()].filter(s=>s.size>1).length},null,2));
