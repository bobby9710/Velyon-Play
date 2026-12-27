import {validEpisodeCues,type EpisodeCues} from "./episodeCues.ts";
import {completeVisualScan,visualFrameLimit,type EpisodeSignature,type VisualFrame} from "./episodeRecognition.ts";
export type ScanRow={id:string;source:string;cues:EpisodeCues;signature:EpisodeSignature|null};
type Checkpoint={key:string;updated:number;rows:ScanRow[]};
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const slot="velyon-episode-scan-v5",ttl=7*86400000,maxChars=3_500_000;
function framesOK(frames:VisualFrame[],duration:number){return Array.isArray(frames)&&frames.length<=visualFrameLimit&&frames.every((f,i)=>f&&Number.isFinite(f.time)&&f.time>=0&&f.time<=duration&&(i===0||f.time>frames[i-1].time)&&Array.isArray(f.signature)&&f.signature.length===144&&f.signature.every(v=>Number.isInteger(v)&&Math.abs(v)<=48))}
function signatureOK(s:EpisodeSignature){return s&&(s.step===undefined||s.step===1||s.step===4)&&Number.isFinite(s.duration)&&s.duration>=180&&s.duration<=14400&&framesOK(s.opening,s.duration)&&framesOK(s.closing,s.duration)}
function read(store:Store):Checkpoint|undefined{
 try{const raw=store.getItem(slot);if(!raw||raw.length>maxChars)return;
 const c=JSON.parse(raw, (key,value)=>key==="signature"&&typeof value==="string"?Array.from(atob(value),v=>v.charCodeAt(0)-48):value) as Checkpoint;
 if(typeof c.key!=="string"||!Number.isFinite(c.updated)||Date.now()-c.updated>ttl||!Array.isArray(c.rows)||c.rows.length>100||!c.rows.every(r=>r&&typeof r.id==="string"&&typeof r.source==="string"&&r.cues&&validEpisodeCues(r.cues)&&(r.signature===null||signatureOK(r.signature))))return;
 return c;
 }catch{return}
}
export function loadScanCheckpoint(key:string,ids:readonly string[],store:Store=localStorage){const c=read(store);return c?.key===key&&c.rows.length<=ids.length&&c.rows.every((r,i)=>r.id===ids[i])?c.rows:[]}
export function saveScanCheckpoint(key:string,rows:ScanRow[],store:Store=localStorage){try{const raw=JSON.stringify({key,updated:Date.now(),rows},(key,value)=>key==="signature"&&Array.isArray(value)?btoa(String.fromCharCode(...value.map(v=>v+48))):value);if(raw.length>maxChars)return false;store.setItem(slot,raw);return true}catch{return false}}
export function clearScanCheckpoint(store:Store=localStorage){try{store.removeItem(slot)}catch{}}
export function cachedEpisodeSignature(source:string,store:Store=localStorage){const s=read(store)?.rows.find(r=>r.source===source)?.signature;return s&&completeVisualScan(s)?s:null}
