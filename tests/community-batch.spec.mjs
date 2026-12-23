import {test,expect} from "@playwright/test";
test("lote autorizado identifica uma obra, envia em dois fluxos e retoma apenas a falha",async({page})=>{
  let identifies=0,active=0,peak=0,starts=0,finished=[],fail=true;
  const names=new Map();
  await page.route("**/api/community",r=>{
    if(r.request().method()==="GET")return r.fulfill({json:{list:[]}});
    identifies++;
    return r.fulfill({json:{draft:{title:"Piloto",seriesTitle:"Obra fictícia",kind:"Série",season:1,episode:1,genre:"Drama",image:"",description:"",url:""}}});
  });
  await page.route("**/api/storage*",async r=>{
    if(r.request().method()==="GET")return r.fulfill({json:{enabled:true}});
    const b=r.request().postDataJSON();
    if(b.action==="start"){
      expect(b.authorized).toBe(true);starts++;
      if(b.draft.episode===2&&fail){fail=false;return r.fulfill({status:503,json:{error:"Falha simulada"}})}
      const id=String(b.draft.episode);names.set(id,b.name);
      return r.fulfill({json:{id,url:"https://www.googleapis.com/upload/"+id}});
    }
    finished.push(b.id);return r.fulfill({json:{ok:true}});
  });
  await page.route("https://www.googleapis.com/upload/*",async r=>{
    active++;peak=Math.max(active,peak);await new Promise(resolve=>setTimeout(resolve,100));active--;
    return r.fulfill({headers:{"Access-Control-Allow-Origin":"*"},json:{ok:true}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Comunidade",{exact:true}).click();
  await page.getByRole("button",{name:"Enviar lote ou pasta"}).click();
  const panel=page.locator(".vc-batch");
  await panel.getByLabel("Selecionar vídeos").setInputFiles([3,1,2].map(n=>({name:"Obra.fictícia.S01E0"+n+".mp4",mimeType:"video/mp4",buffer:Buffer.from("test")})).concat([{name:"leia-me.txt",mimeType:"text/plain",buffer:Buffer.from("ignore")}]));
  await expect(panel).toContainText("3 vídeos");
  await expect(panel).toContainText("1 arquivo(s) ignorado(s)");
  await panel.getByRole("button",{name:"Identificar lote"}).click();
  await expect(panel.getByRole("button",{name:"Enviar lote para análise"})).toBeDisabled();
  expect(identifies).toBe(1);
  await expect(panel.getByLabel("Episódio")).toHaveCount(3);
  await panel.getByRole("checkbox").check();
  await panel.getByRole("button",{name:"Enviar lote para análise"}).click();
  await expect(panel).toContainText("1 envio(s) não concluído(s)");
  await expect(panel).toContainText("2/3 enviados");
  await panel.getByRole("button",{name:"Retomar pendentes"}).click();
  await expect(panel).toContainText("3/3 enviados");
  expect(starts).toBe(4);expect(finished.sort()).toEqual(["1","2","3"]);expect(peak).toBeLessThanOrEqual(2);
});
test("seletor de pasta permite subpastas e bloqueia episódios duplicados",async({page})=>{
  await page.route("**/api/community",r=>r.fulfill({json:r.request().method()==="GET"?{list:[]}:{draft:{title:"Episódio",seriesTitle:"Teste",kind:"Série",season:1,episode:1,genre:"",image:"",description:"",url:""}}}));
  await page.route("**/api/storage",r=>r.fulfill({json:{enabled:true}}));
  await page.goto("/");await page.locator("#app-sidebar").getByText("Comunidade",{exact:true}).click();
  await page.getByRole("button",{name:"Enviar lote ou pasta"}).click();
  const panel=page.locator(".vc-batch");await expect(panel.getByLabel("Selecionar pasta")).toHaveAttribute("webkitdirectory","");
  await panel.getByLabel("Selecionar vídeos").setInputFiles(["Teste.S01E01.mp4","Teste.S01E01.webm"].map(name=>({name,mimeType:"video/mp4",buffer:Buffer.from("test")})));
  await panel.getByRole("button",{name:"Identificar lote"}).click();
  await expect(panel.getByText("Episódio duplicado no lote.")).toHaveCount(2);
  await panel.getByRole("checkbox").check();
  await expect(panel.getByRole("button",{name:"Enviar lote para análise"})).toBeDisabled();
  await panel.getByLabel("Episódio").last().fill("2");
  await expect(panel.getByRole("button",{name:"Enviar lote para análise"})).toBeEnabled();
});
test("pasta inteira seleciona vídeos nas subpastas, sem enviar arquivos auxiliares",async({page},testInfo)=>{
  const {mkdir,writeFile}=await import("node:fs/promises");
  const path=await import("node:path");
  const folder=testInfo.outputPath("obra");
  await mkdir(path.join(folder,"Temporada 1"),{recursive:true});
  await writeFile(path.join(folder,"Temporada 1","Obra S01E01.mp4"),"fixture");
  await writeFile(path.join(folder,"Temporada 1","Obra S01E02.webm"),"fixture");
  await writeFile(path.join(folder,"leia-me.txt"),"fixture");
  await page.route("**/api/community",r=>r.fulfill({json:{list:[]}}));
  await page.route("**/api/storage",r=>r.fulfill({json:{enabled:true}}));
  await page.goto("/");await page.locator("#app-sidebar").getByText("Comunidade",{exact:true}).click();
  await page.getByRole("button",{name:"Enviar lote ou pasta"}).click();
  const panel=page.locator(".vc-batch");
  await panel.getByLabel("Selecionar pasta").setInputFiles(folder);
  await expect(panel).toContainText("2 vídeos");
  await expect(panel).toContainText("1 arquivo(s) ignorado(s)");
});
test("admin confirma seleção e aprova somente os itens escolhidos",async({page})=>{
  const base={title:"Vídeo fictício",kind:"Filme",seriesTitle:"",season:1,episode:0,genre:"",description:"",image:"https://example.org/capa.jpg",url:"https://example.org/video.mp4"};
  let rows=["a","b","c"].map(id=>({_id:id,status:"Pendente",created:1,draft:{...base,title:"Vídeo "+id}}));
  const approved=[];
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:0,items:[]}}));
  await page.route("**/api/community*",r=>{
    if(r.request().method()==="GET")return r.fulfill({json:{list:rows}});
    const b=r.request().postDataJSON();expect(b.action).toBe("approve");
    approved.push(b.id);rows=rows.filter(x=>x._id!==b.id);
    return r.fulfill({json:{ok:true}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
  await page.getByLabel("Chave de administração").fill("x".repeat(32));
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Contribuições"}).click();
  const panel=page.locator(".vc-community");
  await panel.locator("article").filter({hasText:"Vídeo a"}).getByRole("checkbox").check();
  await panel.locator("article").filter({hasText:"Vídeo c"}).getByRole("checkbox").check();
  page.once("dialog",d=>d.accept());
  await panel.getByRole("button",{name:"Aprovar selecionados"}).click();
  await expect(panel).toContainText("2 aprovado(s)");
  expect(approved).toEqual(["a","c"]);await expect(panel).toContainText("Vídeo b");
});

test("prévia dos metadados e nova busca antes de enviar o lote",async({page})=>{
  const drafts=[];
  await page.route("**/api/community",r=>{
    if(r.request().method()==="GET")return r.fulfill({json:{list:[]}});
    drafts.push(r.request().postDataJSON());
    return r.fulfill({json:{draft:{title:"Obra fictícia",seriesTitle:"",kind:"Filme",season:1,episode:0,genre:"Drama",image:"https://example.org/poster.svg",description:"Sinopse fictícia",year:2025,durationMinutes:95,metadataSources:["TMDB"],url:""}}});
  });
  await page.route("https://example.org/poster.svg",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150" fill="purple"/></svg>'}));
  await page.route("**/api/storage",r=>r.fulfill({json:{enabled:true}}));
  await page.goto("/");await page.locator("#app-sidebar").getByText("Comunidade",{exact:true}).click();
  await page.getByRole("button",{name:"Enviar lote ou pasta"}).click();
  const panel=page.locator(".vc-batch");
  await panel.getByLabel("Selecionar vídeos").setInputFiles({name:"Obra.ficticia.2025.mkv",mimeType:"video/x-matroska",buffer:Buffer.from("fixture")});
  await panel.getByRole("button",{name:"Identificar lote"}).click();
  await expect(panel.getByAltText("Capa de Obra fictícia")).toBeVisible();
  await expect(panel).toContainText("2025 · Drama · 95 min");
  await expect(panel).toContainText("Sinopse fictícia");
  await expect(panel.getByLabel("Ano")).toHaveValue("2025");
  await panel.getByLabel("Título").fill("Título revisado");
  await panel.getByRole("button",{name:"Buscar metadados novamente"}).click();
  await expect(panel).toContainText("Metadados atualizados.");
  expect(drafts[1].hint).toBe("Título revisado 2025");
  await expect(panel.getByRole("button",{name:"Enviar lote para análise"})).toBeDisabled();
});
