import {test} from 'node:test';
import assert from 'node:assert/strict';
import {energyCollector,matchEnergy} from './acoustic.ts';
const f=(i,seed)=>[0,1,2,3].map(j=>((Math.imul(i+seed+j*1729,2654435761)>>>((i+j)%19))%17)-12);
const data=(n,seed,offset=0)=>Array.from({length:n},(_,i)=>({t:offset+i/4,values:f(i,seed)}));
test('energy summaries are quantized, bounded, and retain no signal',()=>{
 const c=energyCollector(0,1);
 const x=Float32Array.from({length:48000},(_,i)=>Math.sin(i*.07)*.2);
 c.add(x,48000,0);const r=c.finish();assert.equal(r.length,4);
 assert.ok(r.every(z=>z.values.length===4&&z.values.every(Number.isInteger)));
});
test('aligns repeated feature sequence, not incidental isolated similarities',()=>{
 const a=[...data(60,100),...data(300,500,15),...data(80,3000,90)];
 const b=[...data(100,200),...data(300,500,25),...data(80,4000,100)];
 const m=matchEnergy(a,b)[0];assert.ok(m);assert.ok(Math.abs(m.start-15)<1);assert.ok(Math.abs(m.end-90)<1);
 assert.equal(matchEnergy(data(400,987),data(400,258)).length,0);
});
test('terminal matching rejects an additional scene',()=>{
 const a=data(400,500,500);
 const b=[...data(400,500,500),...data(40,3838,600)];
 assert.equal(matchEnergy(a,b,true).length,0);
 assert.ok(matchEnergy(a,a,true).length>0);
});
test('terminal tails require real quiet coverage, never a missing sample',async()=>{
 const {acousticTailConfirmed}=await import('./acoustic.ts');
 const c=energyCollector(0,4);const loud=Float32Array.from({length:96000},(_,i)=>Math.sin(i*.07)*.25);
 c.add(loud,48000,0);c.add(new Float32Array(96000),48000,2);
 const coverage=c.coverage();assert.ok(coverage&&coverage.quietFrom>=2&&coverage.quietFrom<=2.25);
 const s={duration:4,opening:[],closing:[],closingCoverage:coverage};
 assert.equal(acousticTailConfirmed(s,2.25),true);
 assert.equal(acousticTailConfirmed({...s,closingCoverage:undefined},2.25),false);
 assert.equal(acousticTailConfirmed({...s,closingCoverage:{...coverage,quietFrom:null}},2.25),false);
});
