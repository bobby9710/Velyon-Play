import {test} from 'node:test';
import assert from 'node:assert/strict';
import {introTarget,creditsReached,showManualNext,parseEpisodeCues,validEpisodeCues} from '../../src/episodeCues.ts';
import {parseDriveEdits,applyDriveEdits} from '../../src/driveEdits.ts';
test('marcações de episódio respeitam os limites reais e não adivinham cenas',()=>{
 const cues=parseEpisodeCues('3','10','40');
 assert.equal(introTarget(cues,2,50),undefined);
 assert.equal(introTarget(cues,3,50),10);
 assert.equal(introTarget(cues,10,50),undefined);
 assert.equal(creditsReached(cues,39,50),false);
 assert.equal(creditsReached(cues,40,50),true);
 assert.equal(creditsReached(cues,45,40),false);
 assert.equal(creditsReached({},49,50),false);
 assert.equal(introTarget({},1,50),undefined);
 assert.equal(creditsReached(cues,50,Infinity),false);
});
test('rejeita tempos incompletos, negativos, fora de ordem e não numéricos',()=>{
 for(const args of [['','10',''],['-1','10',''],['10','2',''],['2','10','9'],['','','Infinity'],['','','0']]) assert.throws(()=>parseEpisodeCues(...args));
 assert.equal(validEpisodeCues({intro:null}),false);
});
test('edições Drive preservam marcações por episódio sem contaminar outros itens',()=>{
 const edit={key:'drive-1',title:'Episódio',season:1,episode:1,intro:{start:0,end:10},creditsStart:40};
 const edits=parseDriveEdits([edit]);
 assert.deepEqual(edits,[edit]);
 const items=[{id:'drive-1',seriesId:'cloud-series-a'},{id:'drive-2',seriesId:'cloud-series-a'}];
 const applied=applyDriveEdits(items,edits);
 assert.equal(applied[0].creditsStart,40);assert.equal(applied[1].creditsStart,undefined);
 assert.throws(()=>parseDriveEdits([{...edit,creditsStart:5}]));
});

test('atalho manual nos últimos 90 segundos não confirma créditos',()=>{
 assert.equal(showManualNext(1329,1420),false);
 assert.equal(showManualNext(1330,1420),true);
 assert.equal(showManualNext(1400,1420),true);
 assert.equal(creditsReached({},1400,1420),false);
 assert.equal(showManualNext(50,60),false);
 assert.equal(showManualNext(170,Infinity),false);
});
