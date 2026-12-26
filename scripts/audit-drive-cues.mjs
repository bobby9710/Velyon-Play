// Read-only audit against an explicitly selected Velyon preview. No media is saved.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { appendFile } from 'node:fs/promises';

const preview = 'https://velyon-play-p5jc3ajzw-roberts-projects-36e32c85.vercel.app';
const endpoint = preview + '/api/acervo';
const token = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
if (!token) throw new Error('Configure the CI-only VERCEL_AUTOMATION_BYPASS_SECRET before running this audit.');
const headers = {'x-vercel-protection-bypass':token};
const get = async (url) => {
  const r = await fetch(url, {headers,redirect:'manual', signal:AbortSignal.timeout(60000)});
  if (!r.ok || !r.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Preview access or response unavailable (HTTP '+r.status+')');
  }
  return r.json();
};
const status = await get(endpoint+'?status=1');
if (!status.configured || !status.publicAccess) throw new Error('Preview does not permit unauthenticated reads; stopping.');
const catalog = await get(endpoint);
if (catalog.warning || !Array.isArray(catalog.items)) throw new Error('Incomplete catalog; stopping.');
const target = catalog.items.filter(i => i.cloudDrive && typeof i.driveId === 'string' &&
  [i.seriesTitle,i.title].some(t=>typeof t==='string' && t.trim().toLowerCase()==='solo leveling') &&
  Number.isInteger(i.episode)).sort((a,b)=>(a.season??1)-(b.season??1)||a.episode-b.episode);
if (target.length!==26 || new Set(target.map(i=>(i.season??1)+':'+i.episode)).size!==26 ||
    new Set(target.map(i=>i.driveId)).size!==26) throw new Error('Expected exactly 26 distinct episodes; found '+target.length);
const sources = target.map(i=>({season:i.season??1,episode:i.episode,url:'/api/acervo?id='+encodeURIComponent(i.driveId)}));
const allowed = new Set(sources.map(e=>e.url));
const server = await createServer({
  configFile:false, logLevel:'silent',
  plugins:[{name:'audit-page',configureServer(s){s.middlewares.use((req,res,next)=>{
    if(req.url==='/__audit'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Read-only audit</title>');return;}
    if(req.url?.startsWith('/api/') && (!allowed.has(req.url)||req.method!=='GET'||!/^bytes=\\d+-\\d+$/.test(req.headers.range??''))){
      res.statusCode=403;res.end();return;
    }
    next();
  });}}],
  server:{host:'127.0.0.1',port:4178,strictPort:true,proxy:{'/api/acervo':{
    target:preview,changeOrigin:true,secure:true,
    configure(proxy){proxy.on('proxyReq',req=>{req.removeHeader('cookie');req.removeHeader('authorization');req.removeHeader('referer');req.setHeader('x-vercel-protection-bypass',token);});}
  }}}
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:4178/__audit');
  await page.evaluate(async()=>{
    const {scanEpisode}=await import('/src/episodeScan.ts');
    const {scanDriveChapters}=await import('/src/driveEpisodeChapters.ts');
    const {cuesFromPeers,selectCuePeers}=await import('/src/autoDriveEpisodeCues.ts');
    const {mergeRecognizedCues}=await import('/src/episodeRecognition.ts');
    window.auditRows=[];
    window.audit=async(source)=>{
      const c=new AbortController();const timer=setTimeout(()=>c.abort(),15000);
      let chapters;
      try{chapters=await scanDriveChapters(source.url,c.signal)}finally{clearTimeout(timer)}
      const signature=(!chapters.intro||chapters.creditsStart===undefined)?await scanEpisode({url:source.url}):null;
      window.auditRows.push({source,chapters,signature});
      return {opening:signature?.opening.length??0,closing:signature?.closing.length??0,chapters:!!chapters.intro||chapters.creditsStart!==undefined};
    };
    window.auditReport=()=>{
      const rows=window.auditRows;
      return rows.map(r=>{
        const peers=selectCuePeers(r.source,rows.map(x=>x.source)).map(s=>rows.find(x=>x.source.url===s.url)?.signature).filter(Boolean);
        const cues=mergeRecognizedCues(r.chapters,r.signature?cuesFromPeers(r.signature,peers):{});
        return {episode:'S'+r.source.season+'E'+r.source.episode,
          openingFrames:r.signature?.opening.length??0,closingFrames:r.signature?.closing.length??0,
          chapterIntro:!!r.chapters.intro,chapterCredits:r.chapters.creditsStart!==undefined,
          intro:cues.intro??null,credits:cues.creditsStart??null};
      });
    };
  });
  for(const source of sources){
    const counts=await page.evaluate(s=>window.audit(s),source);
    console.log('S'+source.season+'E'+source.episode,JSON.stringify(counts));
  }
  const report=await page.evaluate(()=>window.auditReport());
  const lines=['## Read-only Drive cue audit (PR #32)','',
    '| Episode | Opening frames | Closing frames | Intro | Credits |','|---|---:|---:|---|---|',
    ...report.map(r=>'| '+r.episode+' | '+r.openingFrames+' | '+r.closingFrames+' | '+(r.intro?r.intro.start+'–'+r.intro.end:'unverified')+' | '+(r.credits??'unverified')+' |'),
    '', 'Candidate coverage only; timestamps from visual recognition require playback validation. No media, identifiers or credentials retained.'];
  console.log(lines.join('\n'));
  if(process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,lines.join('\n')+'\n');
  if(report.length!==26||report.some(r=>!r.intro||r.credits===null)) throw new Error('Cue coverage incomplete; release blocked.');
} finally { await browser?.close();await server.close(); }
