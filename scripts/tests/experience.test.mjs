import {test} from "node:test";
import assert from "node:assert/strict";
import {resumeGroup,resumeCandidates,dismissalKey,dismissalMarker,isResumeDismissed,playbackRate} from "../../src/experience.ts";
const older={id:"episode-1",kind:"Série",seriesId:"a"};
const newer={id:"episode-2",kind:"Série",seriesId:"a"};
test("retomada mantém episódio mais recente e separa categorias com identificadores iguais",()=>{
 const anime={id:"anime-1",kind:"Anime",seriesId:"a"};
 const film={id:"film",kind:"Filme"};
 const items=[older,newer,anime,film,{id:"live",kind:"Canal"}];
 assert.deepEqual(resumeCandidates(items,["missing","live",newer.id,older.id,anime.id,film.id],()=>5),[newer,anime,film]);
 assert.notEqual(resumeGroup(anime),resumeGroup(newer));
 assert.deepEqual(resumeCandidates(items,[newer.id,older.id],id=>id===newer.id?Infinity:20),[older]);
});
test("remoção não apaga posições; progresso novo invalida a marca anterior",()=>{
 const marker=dismissalMarker(newer,30);
 assert.equal(dismissalKey(older),dismissalKey(newer));
 assert.equal(isResumeDismissed(newer,30,marker),true);
 assert.equal(isResumeDismissed(newer,31,marker),false);
 assert.equal(isResumeDismissed(older,30,marker),false);
});
test("velocidade aceita somente valores suportados e usa 1x para valores inválidos",()=>{
 for(const value of ["1.25","0.75",2]) assert.equal(playbackRate(value),Number(value));
 for(const value of [null,"garbage","Infinity",0,3,{},1.1]) assert.equal(playbackRate(value),1);
});
test("retomada funciona com 10 mil episódios sem buscas quadráticas",()=>{
 const items=Array.from({length:10_000},(_,i)=>({id:String(i),kind:"Série",seriesId:String(Math.floor(i/10))}));
 const result=resumeCandidates(items,items.map(i=>i.id).reverse(),()=>10);
 assert.equal(result.length,1000);
 assert.equal(result[0].id,"9999");
});
