import {validEpisodeCues,type EpisodeCues} from "./episodeCues.ts";
import {completeVisualScan,visualFrameLimit,type EpisodeSignature,type VisualFrame} from "./episodeRecognition.ts";
import type {AcousticScan,EnergyFrame} from "./episodeAcoustic.ts";
export type ScanRow={id:string;source:string;cues:EpisodeCues;signature:EpisodeSignature|null;acoustic?:AcousticScan|null};
type Checkpoint={key:string;updated:number;rows:ScanRow[]};
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const slot="velyon-episode-scan-v6",oldSlot="velyon-episode-scan-v5",ttl=7*86400000,maxChars=3_500_000;
function framesOK(frames:VisualFrame[],duration:number){return Array.isArray(frames)&&frames.length<=visualFrameLimit&&frames.every((f,i)=>f&&Number.isFinite(f.time)&&f.time>=0&&f.time<=duration&&(i===0||f.time>frames[i-1].time)&&Array.isArray(f.signature)&&f.signature.length===144&&f.signature.every(v=>Number.isInteger(v)&&Math.abs(v)<=48))}
function signatureOK(s:EpisodeSignature){return s&&(s.step===undefined||s.step===0.5||s.step===1||s.step===4)&&Number.isFinite(s.duration)&&s.duration>=180&&s.duration<=14400&&framesOK(s.opening,s.duration)&&framesOK(s.closing,s.duration)}
// Two seven-bit signed values per safe Unicode code unit; exact and smaller
// than base64. No raw images are stored. Validate the range after decoding.
function unpack(value:string){
 if(value.length!==72)throw Error("Invalid visual signature");
 const result:number[]=[];
 for(let i=0;i<value.length;i++){const n=value.charCodeAt(i)-0x4000;if(n<0||n>0x3fff)throw Error("Invalid visual signature");result.push((n>>7)-48,(n&127)-48)}
 return result;
}
function pack(value:number[]){
 if(value.length!==144||value.some(n=>!Number.isInteger(n)||n< -48||n>48))throw Error("Invalid visual signature");
 let result="";for(let i=0;i<144;i+=2)result+=String.fromCharCode(0x4000+((value[i]+48)<<7)+(value[i+1]+48));
 return result;
}
type PackedEnergy={origin:number;data:string};
function energyFramesOK(frames:EnergyFrame[],duration:number){
 return Array.isArray(frames)&&frames.length<=1250&&frames.every((f,i)=>f&&Number.isFinite(f.t)&&f.t>=0&&f.t<=duration&&(i===0||f.t>frames[i-1].t)&&Array.isArray(f.values)&&f.values.length===4&&f.values.every(n=>Number.isInteger(n)&&n>=-16&&n<=15));
}
function acousticOK(s:AcousticScan){
 const c=s?.closingCoverage;
 return !!s&&Number.isFinite(s.duration)&&s.duration>=180&&s.duration<=14400&&energyFramesOK(s.opening,s.duration)&&energyFramesOK(s.closing,s.duration)&&(!c||Number.isFinite(c.from)&&Number.isFinite(c.to)&&c.from>=0&&c.to>=c.from&&c.to<=s.duration+.25&&(c.quietFrom===null||Number.isFinite(c.quietFrom)&&c.quietFrom>=c.from&&c.quietFrom<=c.to));
}
function packEnergy(frames:EnergyFrame[]):PackedEnergy{
 const origin=frames[0]?.t??0;let data="";
 for(const f of frames){const i=Math.round((f.t-origin)*4),v=f.values;if(i<0||i>1250||v.length!==4||v.some(n=>!Number.isInteger(n)||n< -16||n>15))throw Error("Invalid acoustic signature");
 data+=String.fromCharCode(0x4000+i,0x4000+((v[0]+16)<<5)+v[1]+16,0x4000+((v[2]+16)<<5)+v[3]+16)}
 return {origin,data};
}
function unpackEnergy(p:PackedEnergy):EnergyFrame[]{
 if(!p||!Number.isFinite(p.origin)||typeof p.data!=="string"||p.data.length>3750||p.data.length%3)throw Error("Invalid acoustic signature");
 const result:EnergyFrame[]=[];
 for(let k=0;k<p.data.length;k+=3){const i=p.data.charCodeAt(k)-0x4000,a=p.data.charCodeAt(k+1)-0x4000,b=p.data.charCodeAt(k+2)-0x4000;if(i<0||i>1250||a<0||a>1023||b<0||b>1023)throw Error("Invalid acoustic signature");result.push({t:p.origin+i/4,values:[(a>>5)-16,(a&31)-16,(b>>5)-16,(b&31)-16]})}
 return result;
}
function read(store:Store):Checkpoint|undefined{
 try{const raw=store.getItem(slot);if(!raw||raw.length>maxChars)return;
 const c=JSON.parse(raw, (key,value)=>key==="signature"&&typeof value==="string"?unpack(value):key==="acoustic"&&value?{...value,opening:unpackEnergy(value.opening),closing:unpackEnergy(value.closing)}:value) as Checkpoint;
 if(typeof c.key!=="string"||!Number.isFinite(c.updated)||Date.now()-c.updated>ttl||!Array.isArray(c.rows)||c.rows.length>100||!c.rows.every(r=>r&&typeof r.id==="string"&&typeof r.source==="string"&&r.cues&&validEpisodeCues(r.cues)&&(r.signature===null||signatureOK(r.signature))&&(r.acoustic===undefined||r.acoustic===null||acousticOK(r.acoustic))))return;
 return c;
 }catch{return}
}
export function loadScanCheckpoint(key:string,ids:readonly string[],store:Store=localStorage){const c=read(store);return c?.key===key&&c.rows.length<=ids.length&&c.rows.every((r,i)=>r.id===ids[i])?c.rows:[]}
export function saveScanCheckpoint(key:string,rows:ScanRow[],store:Store=localStorage){try{const raw=JSON.stringify({key,updated:Date.now(),rows},(key,value)=>key==="signature"&&Array.isArray(value)?pack(value):key==="acoustic"&&value?{...value,opening:packEnergy(value.opening),closing:packEnergy(value.closing)}:value);if(raw.length>maxChars)return false;try{store.setItem(slot,raw)}catch{if(!store.getItem(oldSlot))return false;store.removeItem(oldSlot);store.setItem(slot,raw)}return true}catch{return false}}
export function clearScanCheckpoint(store:Store=localStorage){try{store.removeItem(slot);store.removeItem(oldSlot)}catch{}}
export function cachedEpisodeSignature(source:string,store:Store=localStorage){const s=read(store)?.rows.find(r=>r.source===source)?.signature;return s&&completeVisualScan(s)?s:null}

export function cachedEpisodeAcoustic(source:string,store:Store=localStorage){const s=read(store)?.rows.find(r=>r.source===source)?.acoustic;return s&&s.opening.length>=160&&s.closingCoverage?s:null}
