import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync,openAsBlob} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recognizeChapters,mergeRecognizedCues,recognizeRepeatedSequences,visualSignature} from '../../src/episodeRecognition.ts';
import {identifyLocalChapters} from '../../src/localEpisodeChapters.ts';
const cs=[{start:0,end:12,title:'Recapitulação'},{start:12,end:40,title:'Abertura'},{start:40,end:160,title:'Episódio'},{start:160,end:180,title:'Créditos finais'}];
test('capítulos identificados em português e inglês; marcações manuais vencem',()=>{
 assert.deepEqual(recognizeChapters(cs,180),{intro:{start:12,end:40},creditsStart:160});
 assert.deepEqual(recognizeChapters(cs.map((c,i)=>({...c,title:['Recap','Opening','Episode','End credits'][i]})),180),{intro:{start:12,end:40},creditsStart:160});
 assert.deepEqual(mergeRecognizedCues({intro:{start:0,end:10}},recognizeChapters(cs,180)),{intro:{start:0,end:10},creditsStart:160});
});
test('não corta cena pós-créditos, título ambíguo, duração inválida ou capítulos sobrepostos',()=>{
 assert.equal(recognizeChapters([...cs.slice(0,3),{start:160,end:174,title:'Créditos finais'},{start:174,end:180,title:''}],180).creditsStart,undefined);
 assert.deepEqual(recognizeChapters([{start:0,end:30,title:'Opening recap'},{start:150,end:180,title:'After credits'}],180),{});
 assert.deepEqual(recognizeChapters(cs,Infinity),{});
 assert.deepEqual(recognizeChapters([...cs,{start:150,end:180,title:'Ending'}],180),{});
 assert.deepEqual(recognizeChapters([...cs,{start:NaN,end:180,title:'Cena'}],180),{});
});
const sig=(seed)=>Array.from({length:144},(_,i)=>((Math.imul(i+seed,2654435761)>>>((i+seed)%20))%50)-25);
const frames=(start,seed,n)=>Array.from({length:n},(_,i)=>({time:start+i*4,signature:sig(seed+i)}));
test('reconhece sequência recorrente apenas quando três episódios concordam',()=>{
 const episodes=[0,4,8].map((offset,i)=>({duration:600,opening:[...frames(offset,100+i*100,3),...frames(offset+12,42,9),...frames(offset+48,600+i*30,3)],closing:frames(579,200,6)}));
 const out=recognizeRepeatedSequences(episodes);
 assert.deepEqual(out[0],{intro:{start:12,end:44},creditsStart:579});
 assert.deepEqual(out[1].intro,{start:16,end:48});
 assert.deepEqual(recognizeRepeatedSequences(episodes.slice(0,2)),[{},{}]);
});
test('rejeita frames estáticos e créditos que não terminam no fim de todos os episódios',()=>{
 const flat=new Uint8ClampedArray(16*9*4);assert.equal(visualSignature(flat),undefined);
 const episodes=[0,1,2].map(i=>({duration:600,opening:Array.from({length:10},(_,j)=>({time:j*4,signature:sig(7)})),closing:frames(i===2?535:579,200,6)}));
 assert.deepEqual(recognizeRepeatedSequences(episodes),[{},{},{}]);
});
test('créditos recorrentes com quadros pretos capturados no final, sem confundir amostras ausentes',()=>{
 const rgba=new Uint8ClampedArray(16*9*4);for(let i=3;i<rgba.length;i+=4)rgba[i]=255;
 const signature=visualSignature(rgba,true);
 assert.deepEqual(signature,Array(144).fill(0));
 assert.equal(visualSignature(rgba),undefined);
 assert.equal(visualSignature(new Uint8ClampedArray(16*9*4),true),undefined);
 const episodes=[0,1,2].map(()=>({duration:600,opening:[],closing:[...frames(571,200,6),{time:595,signature},{time:599,signature}]}));
 assert.deepEqual(recognizeRepeatedSequences(episodes),Array.from({length:3},()=>({creditsStart:571})));
 const missing=episodes.map((e,i)=>i===2?{...e,closing:e.closing.slice(0,-1)}:e);
 assert.deepEqual(recognizeRepeatedSequences(missing),[{},{},{}]);
 const post=episodes.map((e,i)=>i===2?{...e,closing:[...e.closing.slice(0,-1),{time:599,signature:sig(999)}]}:e);
 assert.deepEqual(recognizeRepeatedSequences(post),[{},{},{}]);
 const darkOnly=episodes.map(e=>({...e,closing:e.closing.map(f=>({...f,signature}))}));
 assert.deepEqual(recognizeRepeatedSequences(darkOnly),[{},{},{}]);
});
test('arquivos reais fictícios MKV e MP4 com capítulos, sem ler a mídia inteira',{skip:spawnSync('ffmpeg',['-version']).status!==0},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'velyon-chapters-'));
 try{
  const meta=join(dir,'chapters.txt'),mkv=join(dir,'test.mkv'),mp4=join(dir,'test.mp4');
  writeFileSync(meta,';FFMETADATA1\n'+cs.map(c=>'[CHAPTER]\nTIMEBASE=1/1000\nSTART='+c.start*1000+'\nEND='+c.end*1000+'\ntitle='+c.title+'\n').join(''));
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=blue:s=32x18:r=1','-i',meta,'-map','0:v','-map_metadata','1','-map_chapters','1','-t','180','-c:v','libx264','-pix_fmt','yuv420p',mkv]);
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-i',mkv,'-c','copy',mp4]);
  for(const f of [mkv,mp4])assert.deepEqual(await identifyLocalChapters(await openAsBlob(f)),{intro:{start:12,end:40},creditsStart:160});
  assert.deepEqual(await identifyLocalChapters(new Blob(['invalid'])),{});
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('marcações confirmadas sobrevivem à validação da Comunidade e publicação, não aos filmes',async()=>{
 const {validateDraft}=await import('../../api/community.ts');
 const {importedEntries}=await import('../../src/catalogImport.ts');
 const draft={url:'https://example.org/episode.mp4',title:'Piloto',original:'',kind:'Série',seriesTitle:'Obra fictícia',season:1,episode:1,genre:'Drama',description:'Fictício',image:'https://example.org/poster.png',intro:{start:12,end:40},creditsStart:160};
 const validated=validateDraft(draft);
 assert.deepEqual(validated.intro,draft.intro);
 const {entries}=importedEntries([validated],[],'Autorizado',()=> 'new');
 assert.equal(entries[0].creditsStart,160);
 assert.deepEqual(entries[0].intro,draft.intro);
 assert.throws(()=>validateDraft({...draft,creditsStart:10}));
 assert.equal(validateDraft({...draft,kind:'Filme'}).intro,undefined);
});

test('créditos com texto variável localizado mantêm consenso terminal, sem aceitar cena pós-créditos',()=>{
 const episodes=[0,1,2].map(i=>({duration:600,opening:[],closing:frames(551,200,13).map(f=>({...f,signature:f.signature.map((v,j)=>j%16>=12&&Math.floor(j/16)<6?v+i*16:v)}))}));
 assert.deepEqual(recognizeRepeatedSequences(episodes),Array.from({length:3},()=>({creditsStart:551})));
 const post=episodes.map((e,i)=>i===2?{...e,closing:[...e.closing.slice(0,-1),{time:599,signature:sig(999)}]}:e);
 assert.deepEqual(recognizeRepeatedSequences(post),[{},{},{}]);
});

test('dense visual recognition aligns shifted sequences, tolerates limited interior gaps and protects the final scene',()=>{
 const dense=(start,seed,n)=>Array.from({length:n},(_,i)=>({time:start+i,signature:sig(seed+i)}));
 const episodes=[0,1,3].map((offset,i)=>({duration:600,step:1,
  opening:[...dense(0,1000+100*i,15+offset),...dense(15+offset,100,45),...dense(60+offset,3000+i*200,35)],
  closing:dense(550,900,50)}));
 episodes[1].opening=episodes[1].opening.filter(f=>f.time!==30&&f.time!==31);
 episodes[2].closing=episodes[2].closing.filter(f=>f.time!==565&&f.time!==566);
 const out=recognizeRepeatedSequences(episodes);
 assert.deepEqual(out[0],{intro:{start:15,end:59},creditsStart:550});
 const post=episodes.map((e,i)=>i===2?{...e,closing:[...e.closing.slice(0,-1),{time:599,signature:sig(99999)}]}:e);
 assert.equal(recognizeRepeatedSequences(post)[0].creditsStart,undefined);
 const staticFrames=episodes.map(e=>({...e,opening:e.opening.map(f=>({...f,signature:sig(123)}))}));
 assert.equal(recognizeRepeatedSequences(staticFrames)[0].intro,undefined);
});

test('half-second visual grid preserves shifted full sequences and post-credit protection',()=>{
 const dense=(start,seed,n)=>Array.from({length:n},(_,i)=>({time:start+i*.5,signature:sig(seed+i)}));
 const episodes=[0,.5,1.5].map((offset,i)=>({duration:600,step:.5,
  opening:[...dense(0,1000+i*100,30+offset*2),...dense(15+offset,100,150),...dense(90+offset,3000+i*200,70)],
  closing:dense(510,900,180)}));
 const out=recognizeRepeatedSequences(episodes);
 assert.deepEqual(out[0],{intro:{start:15,end:89.5},creditsStart:510});
 const post=episodes.map((e,i)=>i===2?{...e,closing:[...e.closing.slice(0,-12),...dense(594,3000,12)]}:e);
 assert.equal(recognizeRepeatedSequences(post)[0].creditsStart,undefined);
 assert.deepEqual(recognizeRepeatedSequences([episodes[0],{...episodes[1],step:1},episodes[2]]),[{},{},{}]);
});
