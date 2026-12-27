import test from 'node:test';
import assert from 'node:assert/strict';
import {createReconnectBudget} from '../../src/smartReconnect.ts';
import {originalGeometry,sameGeometry} from '../../src/smartQuality.ts';
import {loadScanCheckpoint,saveScanCheckpoint,cachedEpisodeSignature,clearScanCheckpoint} from '../../src/episodeScanCheckpoint.ts';
test('reconexão usa espera crescente; somente avanço contínuo reinicia o orçamento',()=>{
 const b=createReconnectBudget();assert.equal(b.next(),1000);b.advanced(100);b.interrupted();
 assert.equal(b.next(),3000);assert.equal(b.next(),8000);assert.equal(b.next(),15000);assert.equal(b.next(),undefined);
 for(let i=0;i<5;i++)b.advanced(3);assert.equal(b.next(),1000);
 b.interrupted();b.reset();assert.equal(b.next(),1000);
});
test('geometria original Full HD, 2K e 4K; rejeita redução silenciosa',()=>{
 for(const [width,height] of [[1920,1080],[2560,1440],[3840,2160],[4096,2160]])assert.deepEqual(originalGeometry({width,height}),{width,height});
 assert.throws(()=>originalGeometry({width:7680,height:4320}));
 assert.equal(sameGeometry({width:1920,height:1080},{width:1280,height:720}),false);
});
test('checkpoint recupera 17 dos 26 episódios sem reprocessar e rejeita outra temporada',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const ids=Array.from({length:26},(_,i)=>String(i));
 const signature={duration:600,opening:[{time:12,signature:Array(144).fill(0)}],closing:[]};
 const rows=ids.slice(0,17).map(id=>({id,source:'/api/acervo?id='+id,cues:{},signature}));
 assert.equal(saveScanCheckpoint('season',rows,storage),true);
 assert.deepEqual(loadScanCheckpoint('season',ids,storage),rows);
 assert.equal(cachedEpisodeSignature('/api/acervo?id=7',storage),null); // partial checkpoint remains resumable, not a playback cache hit
 const frame=time=>({time,signature:Array(144).fill(0)});
 const complete={duration:600,opening:Array.from({length:46},(_,i)=>frame(i*4)),closing:Array.from({length:22},(_,i)=>frame(515+i*4))};
 const completeRows=rows.map((r,i)=>i===7?{...r,signature:complete}:r);
 assert.equal(saveScanCheckpoint('season',completeRows,storage),true);
 assert.deepEqual(cachedEpisodeSignature('/api/acervo?id=7',storage),complete);
 assert.deepEqual(loadScanCheckpoint('other',ids,storage),[]);
 assert.deepEqual(loadScanCheckpoint('season',ids.toReversed(),storage),[]);
 clearScanCheckpoint(storage);assert.deepEqual(loadScanCheckpoint('season',ids,storage),[]);
 assert.equal(saveScanCheckpoint('season',rows,{...storage,setItem(){throw Error('Quota')}}),false);
});

test('dense checkpoints preserve 26 complete episode signatures without exceeding browser storage budget',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{assert.ok(v.length<3_500_000);data.set(k,v)},removeItem:k=>data.delete(k)};
 const frame=time=>({time,signature:Array.from({length:144},(_,i)=>(i%97)-48)});
 const signature={duration:1400,step:1,opening:Array.from({length:301},(_,i)=>frame(i)),closing:Array.from({length:120},(_,i)=>frame(1280+i))};
 const ids=Array.from({length:26},(_,i)=>String(i));const rows=ids.map(id=>({id,source:'/api/acervo?id='+id,cues:{},signature}));
 assert.equal(saveScanCheckpoint('dense',rows,storage),true);
 assert.deepEqual(loadScanCheckpoint('dense',ids,storage),rows);
 assert.deepEqual(cachedEpisodeSignature('/api/acervo?id=7',storage),signature);
});

test('compact checkpoint retains all 26 half-second signatures losslessly',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{assert.ok(v.length<2_600_000);data.set(k,v)},removeItem:k=>data.delete(k)};
 const frame=time=>({time,signature:Array.from({length:144},(_,i)=>(i%97)-48)});
 const signature={duration:1400,step:.5,opening:Array.from({length:601},(_,i)=>frame(i*.5)),closing:Array.from({length:240},(_,i)=>frame(1280+i*.5))};
 const ids=Array.from({length:26},(_,i)=>String(i));const rows=ids.map(id=>({id,source:'/api/acervo?id='+id,cues:{},signature}));
 assert.equal(saveScanCheckpoint('dense-half',rows,storage),true);
 assert.deepEqual(loadScanCheckpoint('dense-half',ids,storage),rows);
});

test('checkpoint stores 26 combined scans within browser budget, without losing acoustic bins',async()=>{
 const {cachedEpisodeAcoustic}=await import('../../src/episodeScanCheckpoint.ts');
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{assert.ok(v.length<2_600_000);data.set(k,v)},removeItem:k=>data.delete(k)};
 const frame=time=>({time,signature:Array.from({length:144},(_,i)=>(i%97)-48)});
 const acousticFrame=t=>({t,values:[-13,-10,-4,5]});
 const signature={duration:1400,step:.5,opening:Array.from({length:601},(_,i)=>frame(i*.5)),closing:Array.from({length:240},(_,i)=>frame(1280+i*.5))};
 const acoustic={duration:1400,opening:Array.from({length:1200},(_,i)=>acousticFrame(i*.25)),closing:Array.from({length:480},(_,i)=>acousticFrame(1280+i*.25)),closingCoverage:{from:1280,to:1400,quietFrom:null}};
 const ids=Array.from({length:26},(_,i)=>String(i));const rows=ids.map(id=>({id,source:'/api/acervo?id='+id,cues:{},signature,acoustic}));
 assert.equal(saveScanCheckpoint('combined',rows,storage),true);
 assert.deepEqual(loadScanCheckpoint('combined',ids,storage),rows);
 assert.deepEqual(cachedEpisodeAcoustic('/api/acervo?id=7',storage),acoustic);
});
