import test from 'node:test';
import assert from 'node:assert/strict';
import {createReconnectBudget} from '../../src/smartReconnect.ts';
import {originalGeometry,sameGeometry} from '../../src/smartQuality.ts';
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
