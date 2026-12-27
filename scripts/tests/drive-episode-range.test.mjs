import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDriveRange,driveEpisodeUrl} from '../../src/driveEpisodeRange.ts';
import {identifySourceChapters} from '../../src/localEpisodeChapters.ts';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const origin='https://example.test',route='/api/acervo?id=ficticio';
const signal=new AbortController().signal;
function mock(bytes){
 let transferred=0;
 const fetch=async(_url,opts)=>{
  const [,start,end]=opts.headers.Range.match(/bytes=(\d+)-(\d+)/).map(Number);
  const data=bytes.subarray(start,end+1);transferred+=data.length;
  return new Response(data,{status:206,headers:{'Content-Range':`bytes ${start}-${end}/${bytes.length}`}});
 };
 return {fetch,transferred:()=>transferred};
}
test('only Velyon direct routes and strict bounded ranges',async()=>{
 assert.equal(driveEpisodeUrl(route,origin),origin+route);
 for(const url of ['https://evil.test/api/acervo?id=x','/api/acervo?id=x&other=x','/api/drive/video/x?convert=1','/api/other']) assert.throws(()=>driveEpisodeUrl(url,origin));
 const m=mock(new Uint8Array(100)),r=createDriveRange(route,origin,signal,10,m.fetch);
 assert.equal(await r.getSize(),100);assert.equal((await r.read(5,10)).length,5);
 await assert.rejects(r.read(0,5)); // total budget, including probe
 const bad=createDriveRange(route,origin,signal,100,async()=>new Response(new Uint8Array(100),{status:200}));
 await assert.rejects(bad.getSize(),/leitura parcial/);
 const wrong=createDriveRange(route,origin,signal,100,async()=>new Response(new Uint8Array(2),{status:206,headers:{'Content-Range':'bytes 0-0/100'}}));
 await assert.rejects(wrong.getSize(),/excedeu/);
});
test('Drive range fixture: authentic synthetic MP4/MKV chapters with partial retrieval',{skip:spawnSync('ffmpeg',['-version']).status!==0},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'velyon-drive-cues-'));
 try{
  const meta=join(dir,'chapters.txt'),mkv=join(dir,'test.mkv'),mp4=join(dir,'test.mp4');
  writeFileSync(meta,';FFMETADATA1\n'+[[0,12,'Recapitulação'],[12,40,'Abertura'],[40,160,'Episódio'],[160,180,'Créditos finais']].map(([a,b,t])=>`[CHAPTER]\nTIMEBASE=1/1000\nSTART=${a*1000}\nEND=${b*1000}\ntitle=${t}\n`).join(''));
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=s=128x72:r=4','-i',meta,'-map','0:v','-map_metadata','1','-map_chapters','1','-t','180','-c:v','libx264','-pix_fmt','yuv420p',mkv]);
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-i',mkv,'-c','copy',mp4]);
  for(const path of [mkv,mp4]){
   const bytes=readFileSync(path),m=mock(bytes),r=createDriveRange(route,origin,signal,16*1024*1024,m.fetch);
   assert.deepEqual(await identifySourceChapters({size:await r.getSize(),read:r.read}),{intro:{start:12,end:40},creditsStart:160});
   assert.ok(m.transferred()<bytes.length);
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('aligned cache coalesces tiny reads, preserves byte accuracy and enforces budget',async()=>{
 const {createBufferedDriveRange}=await import('../../src/driveEpisodeRange.ts');
 const bytes=Uint8Array.from({length:64},(_,i)=>i);
 let calls=0;
 const m=mock(bytes),fetch=async(...args)=>{calls++;return m.fetch(...args)};
 const r=createBufferedDriveRange(route,origin,signal,33,fetch,8,2);
 assert.equal(await r.getSize(),64);
 const [a,b]=await Promise.all([r.read(1,3),r.read(4,7)]);
 assert.deepEqual(a,bytes.slice(1,3));assert.deepEqual(b,bytes.slice(4,7));
 assert.equal(calls,2); // size probe + one shared page
 assert.deepEqual(await r.read(6,12),bytes.slice(6,12));
 assert.equal(calls,3);
 await r.read(16,17); // evicts page zero
 await r.read(1,2);
 assert.equal(calls,5);
 await assert.rejects(r.read(24,25),/Limite/);
 assert.equal(m.transferred(),33);
});
test('buffer does not permit full responses, wrong origin or requests after abort',async()=>{
 const {createBufferedDriveRange}=await import('../../src/driveEpisodeRange.ts');
 const c=new AbortController(),m=mock(new Uint8Array(64));
 const r=createBufferedDriveRange(route,origin,c.signal,100,m.fetch,8,2);
 await r.read(1,2);c.abort();await assert.rejects(r.read(1,2),/Limite/);
 assert.throws(()=>createBufferedDriveRange('https://other.test/api/acervo?id=x',origin,signal));
 const wrong=createBufferedDriveRange(route,origin,signal,100,async()=>new Response(new Uint8Array(64),{status:200}),8,2);
 await assert.rejects(wrong.read(1,2),/leitura parcial/);
});
