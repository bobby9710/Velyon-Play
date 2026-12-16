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
  await expect(sources.getByRole("button")).toHaveCount(5);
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
  await expect(panel).toContainText("Pendente");
  expect(catalog.items).toHaveLength(0);
  await nav("Admin");
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Contribuições"}).click();
  await panel.getByText("Revisar").click();
  await panel.getByLabel("Título do episódio").fill("A chegada");
  await panel.getByText("Aprovar e publicar").click();
  await expect(panel).toContainText("Aprovado e publicado");
  await expect(page.getByText(/Catálogo compartilhado · Revisão 1/)).toBeVisible();
});
