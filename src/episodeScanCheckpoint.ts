import {validEpisodeCues,type EpisodeCues} from "./episodeCues.ts";
import {completeVisualScan,visualFrameLimit,type EpisodeSignature,type VisualFrame} from "./episodeRecognition.ts";
export type ScanRow={id:string;source:string;cues:EpisodeCues;signature:EpisodeSignature|null};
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
function read(store:Store):Checkpoint|undefined{
 try{const raw=store.getItem(slot);if(!raw||raw.length>maxChars)return;
 const c=JSON.parse(raw, (key,value)=>key==="signature"&&typeof value==="string"?unpack(value):value) as Checkpoint;
 if(typeof c.key!=="string"||!Number.isFinite(c.updated)||Date.now()-c.updated>ttl||!Array.isArray(c.rows)||c.rows.length>100||!c.rows.every(r=>r&&typeof r.id==="string"&&typeof r.source==="string"&&r.cues&&validEpisodeCues(r.cues)&&(r.signature===null||signatureOK(r.signature))))return;
 return c;
 }catch{return}
}
export function loadScanCheckpoint(key:string,ids:readonly string[],store:Store=localStorage){const c=read(store);return c?.key===key&&c.rows.length<=ids.length&&c.rows.every((r,i)=>r.id===ids[i])?c.rows:[]}
export function saveScanCheckpoint(key:string,rows:ScanRow[],store:Store=localStorage){try{const raw=JSON.stringify({key,updated:Date.now(),rows},(key,value)=>key==="signature"&&Array.isArray(value)?pack(value):value);if(raw.length>maxChars)return false;try{store.setItem(slot,raw)}catch{if(!store.getItem(oldSlot))return false;store.removeItem(oldSlot);store.setItem(slot,raw)}return true}catch{return false}}
export function clearScanCheckpoint(store:Store=localStorage){try{store.removeItem(slot);store.removeItem(oldSlot)}catch{}}
export function cachedEpisodeSignature(source:string,store:Store=localStorage){const s=read(store)?.rows.find(r=>r.source===source)?.signature;return s&&completeVisualScan(s)?s:null}
