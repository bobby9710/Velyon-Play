import {test,expect} from '@playwright/test';
import {createServer} from 'vite';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';

test('Drive visual worker decodes actual synthetic video through strict cached byte ranges',async({page})=>{
 expect(spawnSync('ffmpeg',['-version']).status,'ffmpeg fixture tool required').toBe(0);
 test.setTimeout(110000);
 const folder=await mkdtemp(join(tmpdir(),'velyon-visual-'));
 let server,requests=0,transferred=0;
 try{
  const paths=['fixture.mp4','fixture.webm'];
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=s=320x180:r=8','-t','240','-an','-c:v','libx264','-preset','ultrafast','-g','16','-pix_fmt','yuv420p','-movflags','+faststart',join(folder,paths[0])]);
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-i',join(folder,paths[0]),'-an','-c:v','libvpx','-deadline','realtime','-g','16',join(folder,paths[1])]);
  const fixtures=await Promise.all(paths.map(path=>readFile(join(folder,path))));
  server=await createServer({configFile:false,logLevel:'silent',plugins:[{name:'episode-fixture',configureServer(s){
   s.middlewares.use((req,res,next)=>{
    if(req.url==='/__scan'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Fixture</title>');return}
    const index=['/api/acervo?id=mp4','/api/acervo?id=webm'].indexOf(req.url);
    if(index<0)return next();
    const data=fixtures[index],match=/^bytes=([0-9]+)-([0-9]+)$/.exec(req.headers.range??'');
    if(!match){res.statusCode=400;res.end();return}
    const start=Number(match[1]),end=Number(match[2]);
    if(end<start||end>=data.length){res.statusCode=416;res.end();return}
    requests++;transferred+=end-start+1;
    setTimeout(()=>{res.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+data.length,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Content-Type':index===0?'video/mp4':'video/webm'});res.end(data.subarray(start,end+1))},20);
   });
  }}],server:{host:'127.0.0.1',port:0}});
  await server.listen();
  const port=server.httpServer.address().port;
  await page.goto('http://127.0.0.1:'+port+'/__scan');
  for(const id of ['mp4','webm']){
   const before=requests;
   const result=await page.evaluate(async id=>{
    const {scanEpisode}=await import('/src/episodeScan.ts');
    const s=await scanEpisode({url:'/api/acervo?id='+id},undefined,35000);
    return s&&{opening:s.opening.length,closing:s.closing.length,last:s.closing.at(-1)?.time,duration:s.duration,step:s.step};
   },id);
   expect(result?.opening).toBeGreaterThan(20);
   expect(result?.closing).toBeGreaterThan(20);
   expect(result?.step).toBe(.5);
   expect(result.duration-result.last).toBeLessThanOrEqual(1.1);
   expect(requests-before).toBeLessThan(40);
  }
  expect(transferred).toBeLessThan(2*128*1024*1024);
 }finally{await server?.close();await rm(folder,{recursive:true,force:true})}
});

test('Drive acoustic fallback reads a real synthetic noise track in a bounded worker',async({page})=>{
 expect(spawnSync('ffmpeg',['-version']).status).toBe(0);
 test.setTimeout(110000);
 const folder=await mkdtemp(join(tmpdir(),'velyon-acoustic-'));
 let server,transferred=0;
 try{
  const path=join(folder,'fixture.mp4');
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=s=160x90:r=1','-f','lavfi','-i','anoisesrc=color=pink:amplitude=0.15:seed=25','-t','240','-c:v','libx264','-c:a','aac','-movflags','+faststart',path]);
  const data=await readFile(path);
  server=await createServer({configFile:false,logLevel:'silent',plugins:[{name:'acoustic-fixture',configureServer(s){
   s.middlewares.use((req,res,next)=>{
    if(req.url==='/__scan'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Fixture</title>');return}
    if(req.url!=='/api/acervo?id=audio')return next();
    const m=/^bytes=([0-9]+)-([0-9]+)$/.exec(req.headers.range??'');
    if(!m){res.writeHead(400);res.end();return}
    const start=Number(m[1]),end=Number(m[2]);if(end<start||end>=data.length){res.writeHead(416);res.end();return}
    transferred+=end-start+1;res.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+data.length,'Content-Length':end-start+1,'Content-Type':'video/mp4'});res.end(data.subarray(start,end+1));
   });
  }}],server:{host:'127.0.0.1',port:0}});
  await server.listen();await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/__scan');
  const result=await page.evaluate(async()=>{const {scanEpisodeAcoustic}=await import('/src/episodeAcousticScan.ts');const s=await scanEpisodeAcoustic('/api/acervo?id=audio');return s&&{opening:s.opening.length,closing:s.closing.length,covered:s.closingCoverage?.to,duration:s.duration}});
  expect(result?.opening).toBeGreaterThan(260);
  expect(result?.closing).toBeGreaterThan(450);
  expect(result?.covered).toBeGreaterThanOrEqual(result.duration-.5);
  expect(transferred).toBeLessThanOrEqual(128*1024*1024);
 }finally{await server?.close();await rm(folder,{recursive:true,force:true})}
});
