import {chromium} from '@playwright/test';
import {spawn} from 'node:child_process';
import {officialStations} from '../src/officialLive.ts';
// Run after npm run build with a working Chromium and external HTTPS access. No media mocks.
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4194','--strictPort'],{stdio:'ignore'});
try{
 await new Promise((r,j)=>{let timer=setInterval(async()=>{try{const response=await fetch('http://127.0.0.1:4194/');if(response.ok){clearInterval(timer);r()}}catch{}},300);setTimeout(()=>{clearInterval(timer);j(Error('server timeout'))},10000).unref()});
 const browser=await chromium.launch({executablePath:process.env.VELYON_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
 try{
 // Limit simultaneous connections; avoid artificial failures on constrained networks.
 const results=[];
 for(let i=0;i<officialStations.length;i+=3){results.push(...await Promise.all(officialStations.slice(i,i+3).map(async s=>{
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  let failed=[];
  p.on('requestfailed',r=>{if(/m3u8|\.ts(?:\?|$)|\.m4s/.test(r.url())&&failed.length<5)failed.push({error:r.failure()?.errorText,domain:new URL(r.url()).hostname})});
  try{
  await p.goto('http://127.0.0.1:4194/',{waitUntil:'domcontentloaded',timeout:20000});
  await p.getByRole('button',{name:'TV ao Vivo',exact:true}).first().click({timeout:12000});
  await p.getByRole('button',{name:'Canais',exact:true}).click();
  await p.getByLabel('Lista de canais').selectOption('official');
  const card=p.locator('.official-channel-card').filter({hasText:s.title});await card.scrollIntoViewIfNeeded();
  const logo=await card.locator('img').evaluate(async i=>{await i.decode();return {src:i.getAttribute('src'),width:i.naturalWidth,height:i.naturalHeight}});
  await card.click({timeout:8000});
  const v=p.locator('.player-overlay video');await v.waitFor({timeout:15000});
  await p.waitForFunction(()=>{const v=document.querySelector('.player-overlay video');return v&&v.videoWidth>0&&v.getVideoPlaybackQuality().totalVideoFrames>20},{},{timeout:35000});
  const sample=()=>v.evaluate(v=>({time:v.currentTime,frames:v.getVideoPlaybackQuality().totalVideoFrames,width:v.videoWidth,height:v.videoHeight,paused:v.paused}));
  const a=await sample();await p.waitForTimeout(3500);const b=await sample();
  const result={station:s.title,logo,delta:Math.round((b.time-a.time)*100)/100,frames:b.frames-a.frames,resolution:b.width+'x'+b.height,passed:b.time-a.time>1.5&&b.frames-a.frames>10&&!b.paused,networkErrors:failed};console.log(JSON.stringify(result));return result;
  }catch(e){const result={station:s.title,passed:false,error:String(e).slice(0,500),networkErrors:failed};console.log(JSON.stringify(result));return result}
  finally{await p.close()}
 })));}
 if(results.some(r=>!r.passed))process.exitCode=1;
 }finally{await browser.close()}
}finally{server.kill()}
