import {test,expect} from "@playwright/test";
import {execFileSync} from "node:child_process";
import {writeFileSync} from "node:fs";
test("MKV real converte antes do envio e bloqueia arquivo inválido",async({page},info)=>{
  test.setTimeout(120000);
  const source=info.outputPath("Obra S01E01.mkv"), second=info.outputPath("Obra S01E02.mkv"), sub=info.outputPath("sub.srt"), output=info.outputPath("converted.mp4");
  writeFileSync(sub,"1\n00:00:00,100 --> 00:00:01,800\nLegenda fictícia\n");
  execFileSync("ffmpeg",["-loglevel","error","-y","-f","lavfi","-i","testsrc2=size=160x90:rate=10","-f","lavfi","-i","anullsrc=r=48000:cl=5.1","-f","lavfi","-i","sine=frequency=550","-i",sub,"-t","2","-map","0:v","-map","1:a","-map","2:a","-map","3:s","-c:v","libx264","-pix_fmt","yuv420p","-c:a","ac3","-metadata:s:a:0","language=por","-metadata:s:a:1","language=eng","-c:s","srt","-metadata:s:s:0","language=por",source]);
  writeFileSync(second,"invalid MKV");
  let starts=0,uploads=0;
  await page.route("**/api/community",r=>r.fulfill({json:r.request().method()==="GET"?{list:[]}:{draft:{title:"Piloto",seriesTitle:"Obra",kind:"Série",season:1,episode:1,genre:"Drama",image:"",description:"",url:""}}}));
  await page.route("**/api/storage*",r=>{
    if(r.request().method()==="GET")return r.fulfill({json:{enabled:true}});
    const b=r.request().postDataJSON();
    if(b.action==="start"){starts++;expect(b.name).toBe("Obra S01E01.mp4");expect(b.authorized).toBe(true);return r.fulfill({json:{id:"fixture",url:"https://www.googleapis.com/upload/fixture"}})}
    return r.fulfill({json:{ok:true}});
  });
  await page.route("https://www.googleapis.com/upload/fixture",r=>{
    const bytes=r.request().postDataBuffer();expect(bytes.subarray(4,8).toString()).toBe("ftyp");uploads++;writeFileSync(output,bytes);
    return r.fulfill({headers:{"Access-Control-Allow-Origin":"*"},json:{ok:true}});
  });
  await page.goto("/");await page.locator("#app-sidebar").getByText("Comunidade",{exact:true}).click();
  await page.getByRole("button",{name:"Enviar lote ou pasta"}).click();
  const panel=page.locator(".vc-batch");
  await panel.getByLabel("Selecionar vídeos").setInputFiles([source,second]);
  await panel.getByRole("button",{name:"Identificar lote"}).click();
  await panel.getByRole("checkbox").check();
  await panel.getByRole("button",{name:"Enviar lote para análise"}).click();
  await expect(panel).toContainText("1/2 enviados",{timeout:100000});
  await expect(panel).toContainText("Arquivo MKV inválido.");
  expect(starts).toBe(1);expect(uploads).toBe(1);
  const result=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",output]));
  expect(result.streams.map(s=>s.codec_name)).toEqual(["h264","aac","aac","mov_text"]);
  expect(result.streams.slice(1).map(s=>s.tags.language)).toEqual(["por","eng","por"]);
  expect(result.streams[1].channels).toBe(6);
  expect(Number(result.format.duration)).toBeGreaterThan(1.8);
  execFileSync("ffmpeg",["-v","error","-xerror","-i",output,"-map","0:v","-map","0:a","-f","null","-"]);
});
test("MKV VP9/Opus individual é recodificado e mantém a saída em uma nova tentativa",async({page},info)=>{
  test.setTimeout(120000);
  const source=info.outputPath("Filme fictício.mkv"), output=info.outputPath("converted.mp4");
  execFileSync("ffmpeg",["-loglevel","error","-y","-f","lavfi","-i","testsrc2=size=160x90:rate=10","-f","lavfi","-i","sine=frequency=440","-t","2","-c:v","libvpx-vp9","-c:a","libopus",source]);
  let starts=0,uploads=0;
  await page.route("**/api/community",r=>r.fulfill({json:r.request().method()==="GET"?{list:[]}:{draft:{title:"Filme fictício",seriesTitle:"",kind:"Filme",season:1,episode:0,genre:"Drama",image:"",description:"",url:""}}}));
  await page.route("**/api/storage*",r=>{
    if(r.request().method()==="GET")return r.fulfill({json:{enabled:true}});
    const b=r.request().postDataJSON();
    if(b.action==="start"){starts++;expect(b.name).toBe("Filme fictício.mp4");return r.fulfill({json:{id:"fixture",url:"https://www.googleapis.com/upload/fixture"}})}
    if(starts===1&&uploads===1&& !failed){failed=true;return r.fulfill({status:503,json:{error:"Falha simulada"}})}
    return r.fulfill({json:{ok:true}});
  });
  let failed=false;
  await page.route("https://www.googleapis.com/upload/fixture",r=>{
    uploads++;writeFileSync(output,r.request().postDataBuffer());
    return r.fulfill({headers:{"Access-Control-Allow-Origin":"*"},json:{ok:true}});
  });
  await page.goto("/");await page.locator("#app-sidebar").getByText("Comunidade",{exact:true}).click();
  await page.getByRole("button",{name:"Enviar arquivo",exact:true}).click();
  await page.getByLabel("Escolher vídeo").setInputFiles(source);
  await page.getByRole("checkbox").check({timeout:15000});
  await page.getByRole("button",{name:"Enviar para análise"}).click();
  await expect(page.getByText("Falha simulada")).toBeVisible({timeout:100000});
  await page.getByRole("button",{name:"Retomar envio"}).click();
  await expect(page.getByText("Enviado para análise. Acompanhe em Meus envios.")).toBeVisible({timeout:30000});
  expect(starts).toBe(1);expect(uploads).toBe(1);
  const result=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",output]));
  expect(result.streams.map(s=>s.codec_name)).toEqual(["h264","aac"]);
  execFileSync("ffmpeg",["-v","error","-xerror","-i",output,"-f","null","-"]);
});
test("seletor de pasta exclui vídeos auxiliares e apresenta motivos",async({page},info)=>{
  const {mkdirSync}=await import("node:fs");
  const folder=info.outputPath("Temporada");
  mkdirSync(folder+"/Extras",{recursive:true});
  for(const file of ["Obra S01E01.mkv","Tutorial DNS fictício.mkv","Obra sample.mkv","Extras/Bonus.mkv","capa.jpg"])writeFileSync(folder+"/"+file,"fixture");
  await page.route("**/api/community",r=>r.fulfill({json:{list:[]}}));
  await page.route("**/api/storage",r=>r.fulfill({json:{enabled:true}}));
  await page.goto("/");await page.locator("#app-sidebar").getByText("Comunidade",{exact:true}).click();
  await page.getByRole("button",{name:"Enviar lote ou pasta"}).click();
  const panel=page.locator(".vc-batch");
  await panel.getByLabel("Selecionar pasta").setInputFiles(folder);
  await expect(panel.locator(".vc-batch-row")).toHaveCount(1);
  await expect(panel.locator(".vc-batch-row")).toContainText("Obra S01E01.mkv");
  await panel.getByText("4 arquivo(s) ignorado(s) — ver motivos").click();
  await expect(panel.getByText("Tutorial DNS fictício.mkv",{exact:false})).toBeVisible();
  await expect(panel.getByText("Vídeo auxiliar (tutorial, amostra, trailer ou extra).",{exact:false})).toHaveCount(3);
});
