import {test,expect,chromium} from "@playwright/test";
import {execFileSync} from "node:child_process";
import {mkdirSync,readdirSync,rmSync,statSync,writeFileSync,readFileSync} from "node:fs";
import path from "node:path";
import {readMp4Index,audioPatches,patchMp4Range,readTextSubtitleTracks} from "../scripts/mp4-playback.mjs";
const assets=readdirSync("dist/assets");
const workerUrl="/assets/"+assets.find(f=>/^mkvDisk\.worker-.*\.js$/.test(f));
const converterUrl="/assets/"+assets.find(f=>/^mkvConvert-.*\.js$/.test(f));
async function fixturePage(page){
  await page.route("**/converter-fixture",r=>r.fulfill({contentType:"text/html",body:'<div id="root"></div><input id="fixture-file" type="file">'}));
  await page.goto("/converter-fixture");
}
async function convert(page,source,target,forceDisk=false){
  await page.locator("#fixture-file").setInputFiles(source);
  const [download,details]=await Promise.all([
    page.waitForEvent("download",{timeout:300000}),
    page.evaluate(async({workerUrl,converterUrl,forceDisk})=>{
      const file=document.querySelector("#fixture-file").files[0];
      let output;
      if(forceDisk){
        const name=crypto.randomUUID()+".mp4",worker=new Worker(workerUrl,{type:"module"});
        try{
          await new Promise((resolve,reject)=>{
            worker.onmessage=({data})=>{if(data.type==="done")resolve();else if(data.type==="error")reject(Error(data.message))};
            worker.onerror=e=>reject(Error(e.message));worker.postMessage({file,name});
          });
          output=await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle("velyon-converter-v3")).getFileHandle(name)).getFile();
        }finally{worker.terminate()}
      }else{
        const {convertMkv}=await import(converterUrl);
        output=await convertMkv(file,()=>{});
      }
      const a=document.createElement("a");a.href=URL.createObjectURL(output);a.download="converted.mp4";a.click();
      return {input:file.size,output:output.size};
    },{workerUrl,converterUrl,forceDisk})
  ]);
  if(target)await download.saveAs(target);
  return {...details,path:target||await download.path()};
}
function probe(file){
  return JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file]));
}
test("conversão em disco mantém vídeo H264, áudio 5.1, dois idiomas sem dependências locais",async({page},info)=>{
  test.setTimeout(180000);
  const root=info.outputPath("stream-audio");mkdirSync(root,{recursive:true});const src=path.join(root,"Filme.mkv"),dst=path.join(root,"Filme.mp4");
  try{
    execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","testsrc2=size=160x90:rate=10","-f","lavfi","-i","anullsrc=r=48000:cl=5.1","-f","lavfi","-i","sine=frequency=440","-t","5","-map","0:v","-map","1:a","-map","2:a","-c:v","libx264","-pix_fmt","yuv420p","-c:a:0","ac3","-c:a:1","aac","-metadata:s:a:0","language=por","-metadata:s:a:1","language=eng",src]);
    await fixturePage(page);await convert(page,src,dst,true);
    const p=probe(dst);expect(p.streams.map(s=>s.codec_name)).toEqual(["h264","aac","aac"]);expect(p.streams[1].channels).toBe(6);expect(p.streams.slice(1).map(s=>s.tags.language)).toEqual(["por","eng"]);
    execFileSync("ffmpeg",["-v","error","-xerror","-i",dst,"-map","0:v","-map","0:a","-f","null","-"]);
  }finally{rmSync(root,{recursive:true,force:true})}
});
test("MKV grande com áudio duplo e legendas é convertido no navegador e conserva a duração",async({},info)=>{
  test.setTimeout(600000);
  const root=info.outputPath("stream-large");mkdirSync(root,{recursive:true});const src=path.join(root,"Filme.mkv"),dst=path.join(root,"Filme.mp4");
  let context;
  try{
    // Synthetic CBR video yields real multi-GiB media, not a sparse placeholder.
    const seconds=Number(process.env.VELYON_LARGE_FIXTURE_SECONDS||360);
    const sub=path.join(root,"pt.srt"),en=path.join(root,"en.srt");
    writeFileSync(sub,"1\n00:00:01,000 --> 00:00:03,000\nLegenda teste\n");
    writeFileSync(en,"1\n00:00:01,000 --> 00:00:03,000\nEnglish test\n");
    execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=green:s=320x180:r=10","-f","lavfi","-i","anullsrc=r=48000:cl=5.1","-f","lavfi","-i","sine=frequency=440","-i",sub,"-i",en,"-t",String(seconds),"-map","0:v","-map","1:a","-map","2:a","-map","3:s","-map","4:s","-c:v","libx264","-preset","ultrafast","-pix_fmt","yuv420p","-b:v","45M","-minrate","45M","-maxrate","45M","-bufsize","45M","-x264-params","nal-hrd=cbr","-level","4.2","-c:a:0","ac3","-c:a:1","aac","-c:s","srt","-metadata:s:a:0","language=por","-metadata:s:a:1","language=eng","-metadata:s:s:0","language=por","-metadata:s:s:1","language=eng",src]);
    const size=statSync(src).size;expect(size).toBeGreaterThan(1.8*1024**3);
    context=await chromium.launchPersistentContext(path.join(root,"profile"),{baseURL:"http://127.0.0.1:4173",acceptDownloads:true,downloadsPath:root,executablePath:process.env.VELYON_CHROMIUM_PATH||undefined});
    const page=context.pages()[0];await fixturePage(page);console.log("Quota de armazenamento:",await page.evaluate(()=>navigator.storage.estimate()));const result=await convert(page,src,undefined);
    expect(result.input).toBe(size);expect(result.output).toBeGreaterThan(size*.98);
    const p=probe(result.path);expect(p.streams[0].codec_name).toBe("h264");expect(Math.abs(Number(p.format.duration)-seconds)).toBeLessThan(1);
    expect(p.streams.filter(s=>s.codec_type==="audio").map(s=>[s.codec_name,s.tags.language])).toEqual([["aac","por"],["aac","eng"]]);
    expect(p.streams.filter(s=>s.codec_tag_string==="wvtt").map(s=>s.tags.language)).toEqual(["por","eng"]);
    for(const time of [0,seconds-2])execFileSync("ffmpeg",["-v","error","-xerror","-ss",String(time),"-i",result.path,"-t","1","-map","0:v","-map","0:a","-f","null","-"]);
    console.log("Tamanhos reais:",size,result.output,"bytes");
  }finally{await context?.close();rmSync(root,{recursive:true,force:true})}
});
test("legendas internas de texto são preservadas pelo modo incremental",async({page},info)=>{
  test.setTimeout(180000);
  const root=info.outputPath("stream-sub");mkdirSync(root,{recursive:true});const src=path.join(root,"Filme.mkv"),sub=path.join(root,"Legenda.srt"),dst=path.join(root,"Filme.mp4");
  try{
    writeFileSync(sub,"1\n00:00:00,100 --> 00:00:01,800\nLegenda fictícia\n");
    execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=s=160x90:r=10","-i",sub,"-t","2","-c:v","libx264","-c:s","srt","-metadata:s:s:0","language=por",src]);
    await fixturePage(page);await convert(page,src,dst,true);
    const p=probe(dst);console.log(JSON.stringify(p.streams.map(s=>({codec:s.codec_name,tag:s.codec_tag_string,language:s.tags?.language}))));
    const tracks=p.streams.filter(s=>s.codec_tag_string==="wvtt");expect(tracks).toHaveLength(1);
    expect(tracks[0].tags.language).toBe("por");
    const raw=execFileSync("ffprobe",["-v","error","-select_streams",String(tracks[0].index),"-show_packets","-show_data","-of","json",dst]);
    const packets=JSON.parse(raw).packets;
    const cue=packets.find(p=>p.data?.includes("Legenda"));
    expect(cue).toBeTruthy();
    expect(Math.abs(Number(cue.duration_time)-1.7)).toBeLessThan(.06);
  }finally{rmSync(root,{recursive:true,force:true})}
});
test("MKV real de aproximadamente 10 GB respeita o teto de saída sem upload parcial",async({},info)=>{
  test.skip(process.env.VELYON_TEST_10GB!=="1","fixture de 10 GB opcional devido ao espaço em disco");
  test.setTimeout(600000);
  const root=info.outputPath("stream-10gb");mkdirSync(root,{recursive:true});const src=path.join(root,"Filme.mkv");
  let context;
  try{
    execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=green:s=320x180:r=10","-t","1800","-c:v","libx264","-preset","ultrafast","-pix_fmt","yuv420p","-b:v","45M","-minrate","45M","-maxrate","45M","-bufsize","45M","-x264-params","nal-hrd=cbr","-level","4.2",src]);
    expect(statSync(src).size).toBeGreaterThan(10_000_000_000);
    expect(statSync(src).size).toBeLessThan(10*1024**3);
    context=await chromium.launchPersistentContext(path.join(root,"profile"),{baseURL:"http://127.0.0.1:4173",executablePath:process.env.VELYON_CHROMIUM_PATH||undefined});
    const page=context.pages()[0];await fixturePage(page);await page.locator("#fixture-file").setInputFiles(src);
    const result=await page.evaluate(async converterUrl=>{
      const {convertMkv}=await import(converterUrl);
      try{await convertMkv(document.querySelector("#fixture-file").files[0],()=>{});return "Sucesso inesperado"}
      catch(e){return e.message}
    },converterUrl);
    expect(result).toContain("limite atual de envio de 5 GiB");
    const count=await page.evaluate(async()=>{
      const folder=await (await navigator.storage.getDirectory()).getDirectoryHandle("velyon-converter-v3");
      let n=0;for await(const _ of folder.values())n++;return n;
    });
    expect(count).toBe(0);console.log("MKV validado no limite:",statSync(src).size,"bytes; bloqueio seguro sem MP4 parcial");
  }finally{await context?.close();rmSync(root,{recursive:true,force:true})}
});

test("MP4 convertido: áudio e legendas selecionáveis no player Velyon",async({page},info)=>{
  test.setTimeout(180000);
  const root=info.outputPath("player-multitrack");mkdirSync(root,{recursive:true});
  const src=path.join(root,"fixture.mkv"),pt=path.join(root,"pt.srt"),en=path.join(root,"en.srt"),dst=path.join(root,"fixture.mp4");
  try{
    writeFileSync(pt,"1\n00:00:00,100 --> 00:00:05,000\nLegenda ficticia\n");
    writeFileSync(en,"1\n00:00:00,100 --> 00:00:05,000\nEnglish fixture\n");
    execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=green:s=160x90:r=10","-f","lavfi","-i","sine=frequency=440","-f","lavfi","-i","sine=frequency=880","-i",pt,"-i",en,"-t","8","-map","0:v","-map","1:a","-map","2:a","-map","3:s","-map","4:s","-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-c:s","srt","-metadata:s:a:0","language=por","-metadata:s:a:1","language=eng","-metadata:s:s:0","language=por","-metadata:s:s:1","language=eng",src]);
    await fixturePage(page);await convert(page,src,dst,true);
    const title="Obra fictícia multifaixa",stream="https://drive.google.com/file/d/velyon-fixture1234/preview",bytes=readFileSync(dst);
    const read=async(start,length)=>bytes.subarray(start,start+length),index=await readMp4Index(bytes.length,read);
    const subtitles=await readTextSubtitleTracks(index,bytes.length,read);
    const servedAudio=[];
    const item={id:"mkv-multitrack-test",title,kind:"Filme",genre:"Teste",description:"Teste",image:"https://example.org/cover.png",stream,license:"Teste",sourcePage:"https://example.org/fixture",audioLanguages:["pt-BR","en"],subtitleLanguages:["pt-BR","en"],durationMinutes:8/60};
    await page.route("**/catalog.json",r=>r.fulfill({json:{version:1,items:[item]}}));
    await page.route("**/api/community?playback=velyon-fixture1234*",r=>{
      const query=new URL(r.request().url()).searchParams;
      if(query.get("tracks")==="1")return r.fulfill({json:{audio:index.tracks.filter(t=>t.type==="soun").map(t=>({language:t.language})),subtitles}});
      const selected=Number(query.get("audio")||"0"),patches=audioPatches(index,selected);
      servedAudio.push(selected);
      const m=/^bytes=(\d+)-(\d*)$/.exec(r.request().headers().range||"");
      if(!m)return r.fulfill({body:patchMp4Range(bytes,0,patches),contentType:"video/mp4",headers:{"accept-ranges":"bytes"}});
      const start=Number(m[1]),end=Math.min(m[2]?Number(m[2]):bytes.length-1,bytes.length-1);
      return r.fulfill({status:206,body:patchMp4Range(bytes.subarray(start,end+1),start,patches),contentType:"video/mp4",headers:{"accept-ranges":"bytes","content-range":`bytes ${start}-${end}/${bytes.length}`}});
    });
    await page.goto("/");
    await page.getByRole("button",{name:"Pesquisar",exact:true}).first().click();
    await page.getByLabel("Pesquisar no catálogo").fill(title);
    const card=page.locator(".media-card").filter({hasText:title}).first();
    await expect(card).toBeVisible({timeout:15000});
    await card.click();
    await page.getByRole("dialog").getByRole("button",{name:"Assistir",exact:true}).click();
    const player=page.locator(".player-overlay"),video=player.locator("video");
    await expect.poll(()=>video.evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
    // Both tracks need to be selectable and captions actually become active, not just exist in the file.
    const audio=player.getByRole("combobox",{name:"Áudio"}),subs=player.getByRole("combobox",{name:"Legendas"});
    await expect.soft(audio.locator("option")).toHaveCount(2,{timeout:8000});
    await expect.soft(subs.locator("option")).toHaveCount(3,{timeout:8000});
    if(await audio.count()&&await audio.locator("option").count()===2){
      await audio.selectOption({index:1});await expect(audio).toHaveValue("1");
      await expect.poll(()=>servedAudio.includes(1)).toBeTruthy();
      await expect.poll(()=>video.evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
      const frequency=await video.evaluate(async v=>{
        const ctx=new AudioContext(),source=ctx.createMediaElementSource(v),analyser=ctx.createAnalyser();
        analyser.fftSize=4096;source.connect(analyser);analyser.connect(ctx.destination);
        await ctx.resume();await v.play();
        await new Promise(resolve=>setTimeout(resolve,500));
        const data=new Float32Array(analyser.frequencyBinCount);analyser.getFloatFrequencyData(data);
        const peak=data.indexOf(Math.max(...data));const hz=peak*ctx.sampleRate/analyser.fftSize;
        await ctx.close();return hz;
      });
      expect(Math.abs(frequency-880)).toBeLessThan(30);
    }
    if(await subs.count()&&await subs.locator("option").count()===3){
      await subs.selectOption({index:1});
      await video.evaluate(v=>{v.currentTime=1;v.pause()});
      await expect.poll(()=>video.evaluate(v=>Array.from(v.textTracks).some(t=>t.mode==="showing"&&Array.from(t.activeCues||[]).some(c=>c.text?.includes("Legenda ficticia"))))).toBeTruthy();
    }
  }finally{rmSync(root,{recursive:true,force:true})}
});
