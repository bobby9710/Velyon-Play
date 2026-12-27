// Read-only audit against an explicitly selected Velyon preview. No media is saved.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { appendFile } from 'node:fs/promises';
import { applyDriveEdits, parseDriveEdits } from '../src/driveEdits.ts';

const preview = 'https://velyon-play-la75p5uln-roberts-projects-36e32c85.vercel.app';
const endpoint = preview + '/api/acervo';
const token = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
if (!token) throw new Error('Configure the CI-only VERCEL_AUTOMATION_BYPASS_SECRET before running this audit.');
const headers = {'x-vercel-protection-bypass':token};
const get = async (url, extraHeaders={}) => {
  const r = await fetch(url, {headers:{...headers,...extraHeaders},redirect:'manual', signal:AbortSignal.timeout(60000)});
  if (!r.ok || !r.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Preview access or response unavailable (HTTP '+r.status+')');
  }
  return r.json();
};
const status = await get(endpoint+'?status=1');
if (!status.configured || !status.publicAccess) throw new Error('Preview does not permit unauthenticated reads; stopping.');
const catalog = await get(endpoint);
if (catalog.warning || !Array.isArray(catalog.items)) throw new Error('Incomplete catalog; stopping.');
// The player presents Drive entries after applying the shared catalog's
// metadata edits, which may rename series and episode numbers.
const sharedEndpoint=preview+'/api/catalog-shared';
const accept={'Accept':'application/json; velyon-catalog=2'};
const first=await get(sharedEndpoint,accept);
let edits=[...(first.driveEdits??[])];
if(first.format===2){
  const seen=new Set();
  let cursor=first.nextCursor;
  while(cursor!==null){
    if(typeof cursor!=='string'||seen.has(cursor)||seen.size>=200)throw new Error('Invalid shared catalog pagination.');
    seen.add(cursor);
    const page=await get(sharedEndpoint+'?cursor='+encodeURIComponent(cursor),accept);
    if(page.format!==2||page.revision!==first.revision||
      (page.driveEdits===undefined)!==(first.driveEdits===undefined))throw new Error('Shared catalog changed; stopping.');
    edits.push(...(page.driveEdits??[]));
    if(edits.length>10000)throw new Error('Shared catalog too large.');
    cursor=page.nextCursor;
  }
}
edits=parseDriveEdits(edits);
const effective=applyDriveEdits(catalog.items,edits);
console.log('Authenticated preview; Drive entries:',catalog.items.length,'; shared metadata entries:',edits.length);
const normalized=t=>typeof t==='string'?t.trim().toLowerCase():'';
const eligible=effective.filter(i=>i.cloudDrive&&typeof i.driveId==='string'&&
  typeof i.seriesId==='string'&&Number.isInteger(i.episode)&&i.episode>0);
const sortEpisodes=(items)=>items.sort((a,b)=>(a.season??1)-(b.season??1)||a.episode-b.episode);
const isComplete=items=>items.length===26 &&
  new Set(items.map(i=>(i.season??1)+':'+i.episode)).size===26 &&
  new Set(items.map(i=>i.driveId)).size===26 && new Set(items.map(i=>i.seriesId)).size===1 &&
  new Set(items.map(i=>i.season??1)).size===1 && items.every(i=>i.episode<=26);
let target=sortEpisodes(eligible.filter(i=>[i.seriesTitle,i.title].some(t=>normalized(t)==='solo leveling')));
if(!isComplete(target)){
  // The same 26-episode series was displayed as Online HD in this preview.
  // Never choose by count alone: require the known label, unique series and complete episode numbering.
  const groups=new Map();
  for(const i of eligible){
    if(!groups.has(i.seriesId))groups.set(i.seriesId,[]);
    groups.get(i.seriesId).push(i);
  }
  const candidates=[...groups.values()].filter(g=>isComplete(g)&&
    g.every(i=>[i.seriesTitle,i.title].some(t=>normalized(t)==='online hd')));
  if(candidates.length!==1)throw new Error('Target series not uniquely identified. Eligible episode groups: '+[...groups.values()].map(g=>g.length).sort((a,b)=>b-a).join(','));
  target=sortEpisodes(candidates[0]);
  console.log('Matched known preview label Online HD.');
}
console.log('Selected',target.length,'distinct episodes; automatic recognition only.');
const sources = target.map(i=>({season:i.season??1,episode:i.episode,url:'/api/acervo?id='+encodeURIComponent(i.driveId)}));
const allowed = new Set(sources.map(e=>e.url));
const server = await createServer({
  configFile:false, logLevel:'silent',
  plugins:[{name:'audit-page',configureServer(s){s.middlewares.use((req,res,next)=>{
    if(req.url==='/__audit'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Read-only audit</title>');return;}
    if(req.url?.startsWith('/api/') && (!allowed.has(req.url)||req.method!=='GET'||!/^bytes=[0-9]+-[0-9]+$/.test(req.headers.range??''))){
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
  const probe=await page.evaluate(async url=>{
    const response=await fetch(url,{headers:{Range:'bytes=0-0'},redirect:'error',cache:'no-store'});
    const valid=response.status===206 && /^bytes 0-0\/[0-9]+$/.test(response.headers.get('content-range')??'');
    await response.body?.cancel();
    return {status:response.status,valid};
  },sources[0].url);
  console.log('Bounded range preflight:',JSON.stringify(probe));
  if(!probe.valid)throw new Error('Byte-range preflight failed; no episode audit performed.');
  await page.evaluate(async()=>{
    const {scanAcoustic}=await import('/scripts/audit/acousticScan.ts');
    const {matchEnergy,acousticTailConfirmed}=await import('/scripts/audit/acoustic.ts');
    const {scanDriveChapters}=await import('/src/driveEpisodeChapters.ts');
    const {cuesFromPeers,selectCuePeers}=await import('/src/autoDriveEpisodeCues.ts');
    const {mergeRecognizedCues}=await import('/src/episodeRecognition.ts');
    window.auditRows=[];
    window.audit=async(source)=>{
      const c=new AbortController();const timer=setTimeout(()=>c.abort(),15000);
      let chapters;
      try{chapters=await scanDriveChapters(source.url,c.signal)}finally{clearTimeout(timer)}
      const signature=await scanAcoustic(source.url);
      window.auditRows.push({source,chapters,signature});
      return {opening:signature?.opening.length??0,closing:signature?.closing.length??0,chapters:!!chapters.intro||chapters.creditsStart!==undefined};
    };
    window.auditReport=()=>{
      const rows=window.auditRows;
      return rows.map(r=>{
        const peers=selectCuePeers(r.source,rows.map(x=>x.source)).map(s=>rows.find(x=>x.source.url===s.url)?.signature).filter(Boolean);
        const evidence={};
        if(r.signature){
          const collect=(key,terminal,requireQuiet=false)=>{
            const candidates=peers.flatMap((s,i)=>matchEnergy(r.signature[key],s[key],false)
              .filter(x=>!terminal || (r.signature.duration-x.end<=12 && s.duration-x.peerEnd<=12 && (!requireQuiet || (acousticTailConfirmed(r.signature,x.end)&&acousticTailConfirmed(s,x.peerEnd)))))
              .map(x=>({...x,peer:i})));
            const consensus=[];
            for(const a of candidates)for(const b of candidates){
              if(a.peer>=b.peer||Math.abs(a.start-b.start)>2||Math.abs(a.end-b.end)>2)continue;
              const start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
              if(end-start>=60)consensus.push({start,end});
            }
            consensus.sort((a,b)=>(b.end-b.start)-(a.end-a.start));
            const best=consensus[0];
            if(!best||consensus.some(x=>x.end-x.start>=best.end-best.start-4&&(x.end<best.start||x.start>best.end)))return undefined;
            return best;
          };
          evidence.intro=collect('opening',false);
          evidence.credits=collect('closing',true,true);
          evidence.endingCandidate=collect('closing',true,false);
        }
        const cues=mergeRecognizedCues(r.chapters,{intro:evidence.intro,creditsStart:evidence.credits?.start});
        return {episode:'S'+r.source.season+'E'+r.source.episode,
          openingFrames:r.signature?.opening.length??0,closingFrames:r.signature?.closing.length??0,
          chapterIntro:!!r.chapters.intro,chapterCredits:r.chapters.creditsStart!==undefined,
          intro:cues.intro??null,credits:cues.creditsStart??null,endingCandidate:evidence.endingCandidate??null,quiet:r.signature?.closingCoverage?.quietFrom??null};
      });
    };
  });
  for(const source of sources){
    const counts=await page.evaluate(s=>window.audit(s),source);
    console.log('S'+source.season+'E'+source.episode,JSON.stringify(counts));
  }
  const report=await page.evaluate(()=>window.auditReport());
  const lines=['## Read-only acoustic diagnostic (PR #32)','',
    '| Episode | Opening energy bins | Closing energy bins | Intro | Credits | Ending candidate (not verified) | Observed quiet from |','|---|---:|---:|---|---|---|---|',
    ...report.map(r=>'| '+r.episode+' | '+r.openingFrames+' | '+r.closingFrames+' | '+(r.intro?r.intro.start+'–'+r.intro.end:'unverified')+' | '+(r.credits??'unverified')+' | '+(r.endingCandidate?r.endingCandidate.start+'–'+r.endingCandidate.end:'unverified')+' | '+(r.quiet??'unverified')+' |'),
    '', 'Diagnostic broad-band energy candidate coverage only. No raw audio, media, identifiers or credentials retained. No release approval; independent playback and visual validation required.'];
  console.log(lines.join('\n'));
  if(process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,lines.join('\n')+'\n');
  if(report.length!==26||report.some(r=>!r.intro||r.credits===null)) throw new Error('Acoustic candidate coverage incomplete; release blocked.');
  throw new Error('Diagnostic only: playback and visual validation still required.');
} finally { await browser?.close();await server.close(); }
