import {test,expect} from "@playwright/test";
test("comunidade envia, revisa e publica sem expor a fila no catálogo",async({page})=>{
  let rows=[],catalog={version:1,revision:0,items:[]};
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:catalog}));
  await page.route("**/api/community",r=>{
    const request=r.request();
    if(request.method()==="GET")return r.fulfill({json:{list:rows}});
    const body=request.postDataJSON();
    if(body.action==="identify")return r.fulfill({json:{draft:{url:body.url,title:"Piloto",seriesTitle:"Minha série",season:2,episode:3,
      kind:"Série",genre:"Aventura",description:"Um começo.",image:"https://example.org/capa.jpg"}}});
    if(body.action==="submit"){
      expect(body.authorized).toBe(true);
      rows=[{draft:body.draft,status:"Pendente",created:Date.now(),_id:"id1"}];
      return r.fulfill({json:{ok:true}});
    }
    expect(request.headers().authorization).toContain("Bearer ");
    expect(body.action).toBe("approve");
    expect(body.draft.title).toBe("A chegada");
    rows=[];
    catalog={...catalog,revision:1,items:[{...body.draft,seriesId:"shared-series-demo",id:"shared-demo",stream:body.draft.url,sourcePage:body.draft.url,license:"Teste"}]};
    return r.fulfill({json:{catalog}});
  });
  await page.goto("/");
  const nav=name=>page.locator("#app-sidebar").getByRole("button",{name,exact:true}).click();
  await nav("Comunidade");
  const sources=page.getByRole("group",{name:"Fontes e formatos aceitos"});
  await expect(sources.getByRole("button")).toHaveCount(6);
  await sources.getByText("MKV",{exact:true}).click();
  await expect(page.locator("#vc-help")).toContainText("player nativo");
  await sources.getByText("Google Drive").click();
  await expect(page.getByLabel("Link do vídeo",{exact:true})).toBeFocused();
  await expect(page.locator("#vc-help")).toContainText("leitor");
  const size=page.viewportSize();
  await page.setViewportSize({width:360,height:760});
  expect(await sources.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.setViewportSize(size);
  await page.getByLabel("Link do vídeo",{exact:true}).fill("https://example.org/Minha.serie.S02E03.mp4");
  await expect(sources.getByText("MP4")).toHaveAttribute("aria-pressed","true");
  const panel=page.locator(".vc-community");
  await expect(panel.getByLabel("Temporada")).toHaveValue("2");
  await panel.getByRole("checkbox").check();
  await panel.getByText("Enviar para análise").click();
  await expect(panel).toContainText("Aguardando aprovação");
  expect(catalog.items).toHaveLength(0);
  await nav("Admin");
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Contribuições"}).click();
  await panel.getByText("Revisar").click();
  await panel.getByLabel("Título do episódio").fill("A chegada");
  await panel.getByText("Aprovar e publicar").click();
  await expect(page.locator(".vc-toast")).toContainText("Aprovado e publicado");
  await expect(page.getByText(/Catálogo compartilhado · Revisão 1/)).toBeVisible();
});


// Synthetic 3-second color test pattern (96x54 WebM), no external video or codec tools required.
test("extrai uma capa real do arquivo sem depender do TMDB",async({page})=>{
  const video=Buffer.from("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","base64");
  let frame;
  await page.route("**/api/community",route=>{
    if(route.request().method()==="GET")return route.fulfill({json:{list:[]}});
    return route.fulfill({json:{draft:{title:"Não é um monstro",kind:"Filme",seriesTitle:"",season:1,episode:0,genre:"",image:"",description:"",url:""}}});
  });
  await page.route("**/api/storage",route=>{
    if(route.request().method()==="GET")return route.fulfill({json:{enabled:true}});
    const b=route.request().postDataJSON();
    if(b.action==="start"){frame=b.frame;return route.fulfill({status:400,json:{error:"Teste concluído"}})}
    return route.fulfill({status:400,json:{error:"Teste"}})
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Comunidade",{exact:true}).click();
  await page.getByText("Enviar arquivo",{exact:true}).click();
  await page.getByLabel("Escolher vídeo").setInputFiles({name:"Não-é-um-monstro.webm",mimeType:"video/webm",buffer:video});
  await expect(page.getByAltText("Prévia da capa")).toBeVisible({timeout:15000});
  await expect(page.getByText("Quadro selecionado do vídeo")).toBeVisible();
  const dimensions=await page.getByAltText("Prévia da capa").evaluate(img=>[img.naturalWidth,img.naturalHeight]);
  expect(dimensions).toEqual([96,54]);
  await page.locator(".vc-community").getByRole("checkbox").check();
  await page.getByText("Enviar para análise").click();
  await expect(page.getByText("Teste concluído")).toBeVisible();
  expect(frame).toMatch(/^data:image\/jpeg;base64,/);
  expect(frame.length).toBeLessThan(460000);
});

test("status com capas e toast de recusa no histórico do Admin",async({page})=>{
  const base={title:"Curta teste",kind:"Filme",seriesTitle:"",season:1,episode:0,year:2025,description:"",genre:"Curta",url:"https://example.org/video.mp4",image:"https://example.org/cover.svg"};
  const rows=[{_id:"pending",created:Date.now(),draft:base,status:"Pendente"},{_id:"approved",created:Date.now(),draft:{...base,title:"Aprovado teste",image:"https://velyon-play.vercel.app/api/community?cover=approved"},status:"Aprovado"}];
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:0,items:[]}}));
  const cover='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#7555aa"/></svg>';
  await page.route("https://example.org/cover.svg",r=>r.fulfill({contentType:"image/svg+xml",body:cover}));
  await page.route("**/api/community*",r=>{
    const q=new URL(r.request().url()).searchParams;
    if(q.has("cover"))return r.fulfill({contentType:"image/svg+xml",body:cover});
    if(r.request().method()==="POST"){
      const b=r.request().postDataJSON();expect(b.action).toBe("reject");
      rows[0].status="Recusado";rows[0].reason=b.reason;
      return r.fulfill({json:{ok:true}});
    }
    const admin=r.request().headers().authorization;
    const filter=q.get("status")||"Pendente";
    return r.fulfill({json:{list:admin&&filter!=="Todos"?rows.filter(row=>row.status===filter):rows}});
  });
  await page.goto("/");
  const nav=name=>page.locator("#app-sidebar").getByRole("button",{name,exact:true}).click();
  await nav("Comunidade");
  await expect(page.locator(".vc-badge.vc-pending")).toHaveText("Aguardando aprovação");
  await expect(page.locator(".vc-badge.vc-approved")).toHaveText("Aprovado");
  await expect(page.getByAltText("Capa de Aprovado teste")).toBeVisible();
  await expect.poll(()=>page.getByAltText("Capa de Aprovado teste").evaluate(img=>img.naturalWidth)).toBe(160);
  await nav("Admin");
  await page.getByLabel("Chave de administração").fill("x".repeat(32));
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Contribuições"}).click();
  await page.getByRole("button",{name:"Revisar"}).click();
  await page.getByLabel("Motivo da recusa (opcional)").fill("Duplicado");
  await page.getByRole("button",{name:"Recusar",exact:true}).click();
  await expect(page.locator(".vc-toast")).toContainText("Conteúdo recusado");
  await page.getByRole("group",{name:"Filtrar contribuições"}).getByRole("button",{name:"Recusado"}).click();
  await expect(page.locator(".vc-badge.vc-rejected")).toHaveText("Recusado");
  await expect(page.getByText("Motivo: Duplicado")).toBeVisible();
  await expect(page.getByRole("button",{name:"Revisar"})).toHaveCount(0);
});
