import test from "node:test";
import assert from "node:assert/strict";
import {uploadCandidates,episodeCoordinates,episodeKey,batchLimit,maxUploadBytes,dailyUploadBytes,dailyUploadFiles,exceedsDailyUploadLimit,exceedsBatchUploadLimit} from "../../src/communityBatch.ts";
test("limites e seleção: ignora atalhos, documentos, MKV válido e duplicatas",()=>{
  const f=name=>new File(["fixture"],name);
  const result=uploadCandidates(["Minha obra S01E10.mp4","Minha obra S01E02.webm","leia-me.txt","atalho.url","filme.mkv","Minha obra S01E02.webm"].map(f));
  assert.equal(result.ignored,3);
  assert.deepEqual(result.files.map(f=>f.name),["filme.mkv","Minha obra S01E02.webm","Minha obra S01E10.mp4"]);
  assert.equal(batchLimit,50);assert.equal(maxUploadBytes,5*1024**3);assert.equal(dailyUploadBytes,100*1024**3);assert.equal(dailyUploadFiles,200);
});
test("episódios de uma obra ficam agrupados por temporada sem confundir títulos",()=>{
  assert.deepEqual(episodeCoordinates("Minha.obra.S02E03.webm"),{series:"Minha obra",season:2,episode:3});
  assert.deepEqual(episodeCoordinates("Minha obra 3x12.mp4"),{series:"Minha obra",season:3,episode:12});
  assert.equal(episodeCoordinates("Minha obra.mp4"),undefined);
  assert.equal(episodeCoordinates("Minha obra S00E00.mp4"),undefined);
  const base={kind:"Série",seriesTitle:"Minha Óbra",season:2,episode:3};
  assert.equal(episodeKey(base),episodeKey({...base,seriesTitle:"MINHA OBRA"}));
  assert.notEqual(episodeKey(base),episodeKey({...base,season:3}));
  assert.equal(episodeKey({...base,kind:"Filme"}),null);
});

test("permite temporadas maiores e mantém cotas de segurança no servidor",()=>{
  assert.equal(exceedsBatchUploadLimit(50,100*1024**3),false);
  assert.equal(exceedsBatchUploadLimit(51,1),true);
  assert.equal(exceedsBatchUploadLimit(50,100*1024**3+1),true);
  assert.equal(exceedsDailyUploadLimit(200,100*1024**3),false);
  assert.equal(exceedsDailyUploadLimit(201,1),true);
  assert.equal(exceedsDailyUploadLimit(1,100*1024**3+1),true);
  assert.equal(uploadCandidates(Array.from({length:50},(_,i)=>new File(["fixture"],"Obra S01E"+(i+1)+".mp4"))).files.length,50);
});
