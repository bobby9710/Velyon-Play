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
