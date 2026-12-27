import {validEpisodeCues,type EpisodeCues} from "./episodeCues.ts";

export type Chapter={start:number;end:number;title:string};
const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/[.:!?]+$/,"").trim();
const opening=/^(?:abertura|tema de abertura|abertura oficial|opening|opening theme|opening credits|intro|introduction music|op|オープニング)(?:\s*[0-9]+)?$/;
const closing=/^(?:creditos|creditos finais|creditos de encerramento|encerramento|end credits|closing credits|credits|ending|ending theme|outro|ed|エンディング)(?:\s*[0-9]+)?$/;

/** A labelled non-terminal ending may contain an extra scene. Never auto-advance over it. */
export function recognizeChapters(chapters:readonly Chapter[],duration:number):EpisodeCues{
 if(!Number.isFinite(duration)||duration<60||chapters.length>500)return {};
 if(chapters.some(c=>!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<0||c.end<=c.start||c.end>duration+1||typeof c.title!=="string"))return {};
 const sorted=[...chapters].sort((a,b)=>a.start-b.start);
 if(sorted.some((c,i)=>i>0&&sorted[i-1].end>c.start+.05))return {};
 const starts=sorted.filter(c=>opening.test(fold(c.title))&&c.start<=Math.min(240,duration*.35)&&c.end-c.start>=8&&c.end-c.start<=180&&c.end<duration);
 const ends=sorted.filter(c=>closing.test(fold(c.title))&&c.start>=duration*.75&&duration-c.start>=5&&duration-c.start<=300&&Math.abs(c.end-duration)<=1&&!sorted.some(other=>other.start>c.start));
 const result:EpisodeCues={...(starts.length===1?{intro:{start:starts[0].start,end:starts[0].end}}:{}),...(ends.length===1?{creditsStart:ends[0].start}:{})};
 return validEpisodeCues(result)?result:{};
}
export function mergeRecognizedCues(explicit:EpisodeCues,detected:EpisodeCues):EpisodeCues{
 const result={intro:explicit.intro??detected.intro,creditsStart:explicit.creditsStart??detected.creditsStart};
 return validEpisodeCues(result)?result:explicit;
}

// Tiny downsampled visual signatures, not images, audio, or media payloads.
export type VisualFrame={time:number;signature:number[]};
export type EpisodeSignature={duration:number;opening:VisualFrame[];closing:VisualFrame[];step?:1|4};
export const visualStep=1;
export const visualOpeningWindow=300;
export const visualFrameLimit=320;
/** A partially scanned window is useful evidence, but never a durable cache hit. */
export function completeVisualScan(s:EpisodeSignature){
 return s.opening.length>=6&&s.closing.length>=6&&s.duration-s.closing[s.closing.length-1].time<=1.1&&s.opening[s.opening.length-1].time>=Math.min(visualOpeningWindow,s.duration*.3)-2*(s.step??4);
}
export function visualSignature(data:Uint8ClampedArray,terminal=false):number[]|undefined{
 if(data.length!==16*9*4)return;
 const y:number[]=[];let sum=0,sq=0;
 for(let i=0;i<data.length;i+=4){const l=(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722);y.push(l);sum+=l;sq+=l*l}
 const mean=sum/y.length,sd=Math.sqrt(Math.max(0,sq/y.length-mean*mean));
 // Captured black frames are evidence of continuity only in the closing window.
 // Missing/transparent frames are never represented as black.
 if(terminal&&mean<18&&sd<8&&y.every(v=>v<32)&&data.every((v,i)=>i%4!==3||v===255))return Array(144).fill(0);
 if(mean>237||sd<(terminal?10:18)||(!terminal&&mean<18))return; // reject flat cards / opening black
 return y.map(v=>Math.round(Math.max(-3,Math.min(3,(v-mean)/sd))*16));
}
function black(f:VisualFrame){return f.signature.every(v=>v===0)}
function similar(a:VisualFrame,b:VisualFrame){
 if(a.signature.length!==144||b.signature.length!==144)return false;
 if(black(a)||black(b))return black(a)&&black(b);
 let d=0;for(let i=0;i<144;i++)d+=Math.abs(a.signature[i]-b.signature[i]);
 return d/144<=4; // conservative, exposure-normalized pixel distance
}
// Ending titles can change over a shared moving background. Require most
// spatial tiles to agree, bound global distance, and retain terminal consensus.
function similarClosing(a:VisualFrame,b:VisualFrame){
 if(similar(a,b))return true;
 if(a.signature.length!==144||b.signature.length!==144||black(a)||black(b))return false;
 let global=0,matching=0;
 for(let y=0;y<9;y+=3)for(let x=0;x<16;x+=4){
  let distance=0;
  for(let dy=0;dy<3;dy++)for(let dx=0;dx<4;dx++){
   const i=(y+dy)*16+x+dx;
   distance+=Math.abs(a.signature[i]-b.signature[i]);
  }
  global+=distance;if(distance/12<=4.5)matching++;
 }
 return matching>=9&&global/144<=8;
}
function distinct(frames:VisualFrame[]){
 return frames.slice(1).filter((f,i)=>!similar(f,frames[i])).length>=3;
}
function run(a:VisualFrame[],b:VisualFrame[],i:number,j:number,terminal:boolean){
 let n=0;while(i+n<a.length&&j+n<b.length&&(terminal?similarClosing(a[i+n],b[j+n]):similar(a[i+n],b[j+n]))&&
  (n===0||Math.abs(a[i+n].time-a[i+n-1].time-4)<.1&&Math.abs(b[j+n].time-b[j+n-1].time-4)<.1))n++;
 return n;
}
function common(a:VisualFrame[],others:VisualFrame[][],terminal:boolean,duration:number,otherDurations:number[]){
 const choices:{i:number;n:number}[]=[];
 for(let i=0;i<a.length;i++){
  const counts=others.map((b,k)=>{
   let max=0;
   for(let j=0;j<b.length;j++){
    const n=run(a,b,i,j,terminal);
    if(terminal&&(!n||otherDurations[k]-b[j+n-1].time>1.1))continue;
    max=Math.max(max,n);
   }
   return max;
  });
  const n=Math.min(...counts);
  const evidence=a.slice(i,i+n).filter(f=>!black(f));
  // Require six nonblank matching frames and genuine variation. A missing final
  // sample is not proof of a terminal sequence; do not advance over unseen scenes.
  if(evidence.length>=6&&distinct(evidence)&&(terminal?duration-a[i+n-1].time<=1.1:i+n+1<a.length))choices.push({i,n});
 }
 choices.sort((x,y)=>y.n-x.n);
 const best=choices[0];if(!best)return;
 // Two disjoint candidates are ambiguous (recaps, trailers, duplicate sequences).
 if(choices.some(c=>c.n>=best.n-1&&(c.i+c.n<=best.i||best.i+best.n<=c.i)))return;
 return {start:a[best.i].time,end:a[best.i+best.n-1].time};
}
// Dense sampling avoids the phase error of four-second sample grids. Match
// aligned temporal runs, not isolated similar images. A few dropped/changed
// frames inside a run are acceptable, never at the terminal boundary.
type DenseRun={start:number;end:number;matches:Set<number>};
const densePairCache=new WeakMap<VisualFrame[],WeakMap<VisualFrame[],DenseRun[]>>();
function densePair(a:VisualFrame[],b:VisualFrame[],terminal:boolean,duration:number,otherDuration:number):DenseRun[]{
 let cache=densePairCache.get(a);if(!cache){cache=new WeakMap();densePairCache.set(a,cache)}
 const cached=cache.get(b);if(cached)return cached;
 const origin=terminal?duration-1:0,peerOrigin=terminal?otherDuration-1:0;
 const A=new Map(a.map(f=>[Math.round(f.time-origin),f])),B=new Map(b.map(f=>[Math.round(f.time-peerOrigin),f]));
 const first=Math.min(...A.keys()),last=Math.max(...A.keys());
 if(!Number.isFinite(first)||!Number.isFinite(last)||!B.size)return [];
 const low=terminal?0:Math.min(...B.keys())-last,high=terminal?0:Math.max(...B.keys())-first;
 const runs:DenseRun[]=[];
 for(let shift=low;shift<=high;shift++){
  let match:Set<number>=new Set(),start=0,end=0,misses=0;
  const finish=()=>{
   if(match.size>=20&&end-start>=24&&match.size/(end-start+1)>=.78&&
    (terminal?end===0&&Array.from({length:6},(_,i)=>-i).every(i=>match.has(i)):last>end+1)&&
    distinct([...match].map(i=>A.get(i)!).filter(f=>!black(f)))&&[...match].filter(i=>!black(A.get(i)!)).length>=20){
    runs.push({start,end,matches:match});
   }
   match=new Set();misses=0;
  };
  for(let i=first;i<=last;i++){
   const x=A.get(i),y=B.get(i+shift);
   const ok=x&&y&&similarClosing(x,y);
   if(ok){if(!match.size)start=i;end=i;match.add(i);misses=0}
   else if(match.size&&++misses>2)finish();
  }
  finish();
 }
 const result=runs.sort((x,y)=>(y.end-y.start)-(x.end-x.start)).slice(0,24);cache.set(b,result);return result;
}
function denseCommon(a:VisualFrame[],others:VisualFrame[][],terminal:boolean,duration:number,otherDurations:number[]){
 if(others.length!==2)return;
 const pairs=others.map((b,i)=>densePair(a,b,terminal,duration,otherDurations[i]));
 const choices:{start:number;end:number;score:number}[]=[];
 for(const x of pairs[0])for(const y of pairs[1]){
  const start=Math.max(x.start,y.start),end=Math.min(x.end,y.end);
  if(end-start<24)continue;
  const n=end-start+1;
  const overlap=[...x.matches].filter(i=>i>=start&&i<=end&&y.matches.has(i));
  if(overlap.length<20||overlap.length/n<.70)continue;
  // Boundaries must be directly supported by both peers.
  const lo=overlap[0],hi=overlap[overlap.length-1];
  if(hi-lo<24||terminal&&hi!==0)continue;
  choices.push({start:lo,end:hi,score:hi-lo});
 }
 choices.sort((a,b)=>b.score-a.score);
 const best=choices[0];if(!best||choices.some(c=>c.score>=best.score-4&&(c.end<best.start||c.start>best.end)))return;
 const origin=terminal?duration-1:0;
 return {start:best.start+origin,end:best.end+origin};
}
/** Conservative visual candidates; callers must validate consensus and avoid skipping unverified scenes. */
export function recognizeRepeatedSequences(episodes:readonly EpisodeSignature[]):EpisodeCues[]{
 if(episodes.length<3||episodes.length>12||episodes.some(e=>!Number.isFinite(e.duration)||e.duration<180||e.opening.length>visualFrameLimit||e.closing.length>visualFrameLimit))return episodes.map(()=>({}));
 return episodes.map((e,i)=>{
  const other=episodes.filter((_,j)=>j!==i);
  const matcher=episodes.every(x=>x.step===1)?denseCommon:common;
  const a=matcher(e.opening,other.map(x=>x.opening),false,e.duration,other.map(x=>x.duration));
  const b=matcher(e.closing,other.map(x=>x.closing),true,e.duration,other.map(x=>x.duration));
  // Skip only through the last matching sample, not the next unverified scene.
  const result:EpisodeCues={...(a&&a.start<=Math.min(240,e.duration*.3)&&a.end-a.start>=20?{intro:a}:{}),...(b&&b.start>=e.duration*.85?{creditsStart:b.start}:{})};
  return validEpisodeCues(result)?result:{};
 });
}
