import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAutoCueDetector,selectCuePeers,cuesFromPeers} from '../../src/autoDriveEpisodeCues.ts';
const source=(n,season=1)=>({url:'/api/acervo?id=fake'+n,episode:n,season});
const sig=(seed)=>Array.from({length:144},(_,i)=>((Math.imul(i+seed,2654435761)>>>((i+seed)%20))%50)-25);
const frames=(start,seed,n)=>Array.from({length:n},(_,i)=>({time:start+i*4,signature:sig(seed+i)}));
const fixture=(n)=>({duration:600,opening:[...frames(0,100+n*100,3),...frames(12,42,9),...frames(48,600+n*30,33)],closing:frames(579,200,6)});
test('peers are bounded to the current season, closest first, distinct files',()=>{
 assert.deepEqual(selectCuePeers(source(3),[source(3),source(7),source(2),source(2),source(4),source(1),source(5),source(8),source(3,2)]).map(e=>e.episode),[2,4,1,5]);
});
test('automatic detection uses current episode plus two peers, no Admin or catalog writes',async()=>{
 let scanned=[];const signals=[];
 const detector=createAutoCueDetector(async()=>({}),async u=>{scanned.push(u);return fixture(Number(u.at(-1)))});
 await detector(source(3),[source(1),source(2),source(3),source(4)],{},new AbortController().signal,c=>signals.push(c));
 assert.deepEqual(signals.at(-1),{intro:{start:12,end:44},creditsStart:579});
 assert.equal(scanned.length,3);
 await detector(source(2),[source(1),source(2),source(3),source(4)],{},new AbortController().signal,()=>{});
 assert.equal(scanned.length,4); // reuses signatures from previous episode
});
test('chapters take precedence; missing intro alone also triggers detection',async()=>{
 let calls=0;const detector=createAutoCueDetector(async()=>({creditsStart:580}),async u=>{calls++;return fixture(Number(u.at(-1)))});
 const found=[];await detector(source(3),[source(1),source(2),source(3)],{},new AbortController().signal,c=>found.push(c));
 assert.deepEqual(found.at(-1),{intro:{start:12,end:44},creditsStart:580});
 assert.equal(calls,3);
 calls=0;await detector(source(3),[],{intro:{start:10,end:35}},new AbortController().signal,()=>{});
 assert.equal(calls,0);
});
test('no visual agreement, post-credit scene, or cancellation never invents cues',async()=>{
 assert.deepEqual(cuesFromPeers(fixture(3),[fixture(1)]),{intro:undefined,creditsStart:undefined});
 const altered={...fixture(1),closing:frames(535,200,6)};
 assert.equal(cuesFromPeers(fixture(3),[altered,fixture(2)]).creditsStart,undefined);
 const ctl=new AbortController();let count=0;
 const detector=createAutoCueDetector(async()=>({}),async()=>{ctl.abort();return fixture(1)});
 await detector(source(3),[source(1),source(2)],{},ctl.signal,()=>count++);
 assert.equal(count,1); // only initial no-evidence result, nothing after abort
});

test('incomplete visual scans are retried rather than cached',async()=>{
 let calls=0;const detector=createAutoCueDetector(async()=>({}),async()=>{calls++;return {duration:600,opening:[],closing:[]}});
 for(let i=0;i<2;i++)await detector(source(1),[source(1),source(2),source(3)],{},new AbortController().signal,()=>{});
 assert.equal(calls,6);
});
