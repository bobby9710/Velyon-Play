import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recognizeCombinedCues} from '../../src/episodeCombinedCues.ts';
const f=(i,seed)=>[0,1,2,3].map(j=>((Math.imul(i+seed+j*1729,2654435761)>>>((i+j)%19))%17)-12);
const data=(n,seed,offset=0)=>Array.from({length:n},(_,i)=>({t:offset+i/4,values:f(i,seed)}));
const sig=seed=>Array.from({length:144},(_,i)=>((Math.imul(i+seed,2654435761)>>>((i+seed)%20))%50)-25);
const visual=(n,seed,offset=0)=>Array.from({length:n},(_,i)=>({time:offset+i/2,signature:sig(seed+i)}));
const fixture=(i)=>({acoustic:{duration:600,opening:[...data(60+i*4,100+i*17),...data(300,500,15+i),...data(80,3000+i*17,90+i)],closing:data(360,5000,510),closingCoverage:{from:480,to:600,quietFrom:null}},
 visual:{duration:600,step:.5,opening:[...visual(30+i*2,1000+i*17),...visual(150,4000,15+i),...visual(40,7000+i,90+i)],closing:visual(180,9000,510)}});
test('combined audio and visual recognize full opening and verified terminal credits',()=>{
 const r=recognizeCombinedCues(fixture(0),[fixture(1),fixture(2)]);
 assert.deepEqual(r,{intro:{start:15,end:90},creditsStart:510});
});
test('audio agreement alone does not skip unique visuals or post-credit scenes',()=>{
 const current=fixture(0),a=fixture(1),b=fixture(2);
 b.visual.opening=visual(220,70000);
 assert.equal(recognizeCombinedCues(current,[a,b]).intro,undefined);
 b.visual.closing=[...b.visual.closing.slice(0,-12),...visual(12,144000,594)];
 assert.equal(recognizeCombinedCues(current,[a,b]).creditsStart,undefined);
});
test('no samples at the end is not evidence of silence',()=>{
 const current=fixture(0),a=fixture(1),b=fixture(2);
 b.acoustic.closingCoverage=undefined;
 assert.equal(recognizeCombinedCues(current,[a,b]).creditsStart,undefined);
});

test('runtime falls back to cross-modal evidence when visual sequence is fragmented',async()=>{
 const {createAutoCueDetector}=await import('../../src/autoDriveEpisodeCues.ts');
 const fixtures=[0,1,2].map(fixture);
 // Drop enough intervening visual samples to break a contiguous opening,
 // while retaining independent confirmation across the full sequence.
 for(let i=0;i<fixtures.length;i++){
  const s=fixtures[i],start=15+i;
  s.visual.opening=s.visual.opening.filter(f=>f.time<start||f.time>=start+75||Math.floor((f.time-start)*2)%12<5);
 }
 const sources=fixtures.map((_,i)=>({url:'/api/acervo?id='+i,episode:i+1,season:1}));
 let audioCalls=0;const updates=[];
 const detector=createAutoCueDetector(async()=>({}),async u=>fixtures[Number(u.at(-1))].visual,8,async u=>{audioCalls++;return fixtures[Number(u.at(-1))].acoustic});
 await detector(sources[0],sources,{},new AbortController().signal,c=>updates.push(c));
 assert.equal(audioCalls,3);
 assert.deepEqual(updates.at(-1),{intro:{start:15,end:90},creditsStart:510});
});
