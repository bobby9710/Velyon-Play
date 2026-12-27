// Diagnostic-only, non-reversible broad-band energy summaries. No PCM, pitch,
// notes, lyrics, audio clips or media are retained or exported.
export type EnergyFrame={t:number;values:number[]};
export type AcousticScan={duration:number;opening:EnergyFrame[];closing:EnergyFrame[];closingCoverage?:{from:number;to:number;quietFrom:number|null}};
export const step=.25;
export function energyCollector(start:number,end:number){
 const bins=new Map<number,{n:number;p:number[];expected:number}>();let low=0,mid=0;
 return {
  add(samples:Float32Array,rate:number,time:number){
   if(rate<8000||rate>192000||!Number.isFinite(time))return;
   const stride=Math.max(1,Math.floor(rate/12000)),sr=rate/stride;
   const a=1-Math.exp(-2*Math.PI*250/sr),b=1-Math.exp(-2*Math.PI*1700/sr);
   for(let i=0;i<samples.length;i+=stride){
    const t=time+i/rate;if(t<start||t>=end)continue;
    const x=Math.max(-1,Math.min(1,samples[i]));if(!Number.isFinite(x))continue;
    low+=a*(x-low);mid+=b*(x-mid);
    const index=Math.floor((t-start)/step+1e-6);
    let bin=bins.get(index);if(!bin){bin={n:0,p:[0,0,0,0],expected:sr*step};bins.set(index,bin)}
    bin.n++;bin.p[0]+=low*low;bin.p[1]+=(mid-low)**2;bin.p[2]+=(x-mid)**2;bin.p[3]+=x*x;
   }
  },
  coverage(){
   const last=Math.floor((end-start)/step)-1;
   if(last<0)return;
   const full=(i:number)=>{const b=bins.get(i);return !!b&&b.n>=b.expected*.75};
   if(!full(last))return;
   let first=last;while(first>0&&full(first-1))first--;
   let quiet=last+1;
   for(let i=last;i>=first;i--){const b=bins.get(i)!;if(b.p[3]/b.n>1e-7)break;quiet=i}
   return {from:start+first*step,to:start+(last+1)*step,quietFrom:quiet<=last?start+quiet*step:null};
  },
  finish(){
   const valid=[...bins].sort((a,b)=>a[0]-b[0]).filter(([,v])=>v.n>=v.expected*.75&&v.p[3]/v.n>1e-7);
   const levels=valid.map(([,v])=>10*Math.log10(v.p[3]/v.n)).sort((a,b)=>a-b);
   const median=levels[Math.floor(levels.length/2)]??0;
   return valid.map(([i,v])=>({t:start+i*step,values:[
    ...v.p.slice(0,3).map(p=>Math.round(Math.max(-30,Math.min(6,10*Math.log10(Math.max(1e-8,p/v.p[3]))))/2)),
    Math.round(Math.max(-24,Math.min(24,10*Math.log10(v.p[3]/v.n)-median))/3)
   ]}));
  }
 };
}
export type Match={start:number;end:number;peerStart:number;peerEnd:number;score:number};
const average=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length;
// Score a temporal alignment; coarse isolated matching is not sufficient.
export function matchEnergy(a:EnergyFrame[],b:EnergyFrame[],terminal=false):Match[]{
 if(a.length<160||b.length<160||a.length>1250||b.length>1250)return [];
 const ao=a[0].t,bo=b[0].t;
 const A=new Map(a.map(x=>[Math.round((x.t-ao)/step),x])),B=new Map(b.map(x=>[Math.round((x.t-bo)/step),x]));
 const lastA=Math.max(...A.keys()),lastB=Math.max(...B.keys());
 const matches:Match[]=[];
 const low=terminal?Math.max(-80,lastB-lastA-80):-lastA+159,high=terminal?Math.min(80,lastB-lastA+80):lastB-159;
 for(let shift=low;shift<=high;shift++){
  let scores:number[]=[],i0=0,gaps=0;
  const flush=()=>{
   if(scores.length>=160){
    const score=average(scores);
    const end=i0+scores.length-1;
    if(score>=.78&&(!terminal||lastA-end<=4&&lastB-end-shift<=4))
     matches.push({start:ao+i0*step,end:ao+(end+1)*step,peerStart:bo+(i0+shift)*step,peerEnd:bo+(end+shift+1)*step,score});
   }
   scores=[];gaps=0;
  };
  for(let i=Math.max(0,-shift);i<=Math.min(lastA,lastB-shift);i++){
   const x=A.get(i),y=B.get(i+shift);
   // Three broad-band fractions and short-term relative loudness.
   const diff=x&&y?(Math.abs(x.values[0]-y.values[0])+Math.abs(x.values[1]-y.values[1])+Math.abs(x.values[2]-y.values[2])+.6*Math.abs(x.values[3]-y.values[3]))/3.6:Infinity;
   if(diff<=1.25){if(!scores.length)i0=i;scores.push(Math.max(0,1-diff*.18));gaps=0}
   else if(scores.length){scores.push(0);if(++gaps>4){scores.length-=gaps;flush()}}
  }
  if(gaps)scores.length-=gaps;flush();
 }
 return matches.sort((x,y)=>(y.end-y.start)*y.score-(x.end-x.start)*x.score).slice(0,12);
}

/** A quiet ending must be observed, never inferred from missing decoder samples. */
export function acousticTailConfirmed(scan:AcousticScan,end:number){
 if(!Number.isFinite(end)||end>scan.duration+.25||scan.duration-end>12)return false;
 const c=scan.closingCoverage;
 return !!c&&c.to>=scan.duration-.5&&c.from<=end+.25&&
  (scan.duration-end<=.5||c.quietFrom!==null&&c.quietFrom<=end+.5);
}
