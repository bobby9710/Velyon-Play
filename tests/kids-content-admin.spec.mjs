import {test,expect} from "@playwright/test";
test("Kids admin imports a channel, approves existing content and removes only Kids access",async({page,browser})=>{
  const key="fixture-admin-key-with-32-characters",kid="12345678-1234-1234-1234-123456789abc";
  const entry={id:"shared-existing",kind:"Filme",title:"Filme infantil existente",genre:"Animação",description:"Um filme infantil",image:"https://example.test/a.jpg",youtubeId:"aaaaaaaaaaa",sourcePage:"https://www.youtube.com/watch?v=aaaaaaaaaaa",license:"Teste"};
  let catalog={version:1,revision:0,items:[entry]};
  async function mock(target){
    await target.route("https://**",r=>r.abort());
    await target.route("**/api/catalog-shared",r=>{
      if(r.request().method()==="POST"){expect(r.request().headers().authorization).toBe("Bearer "+key);const body=r.request().postDataJSON();expect(body.revision).toBe(catalog.revision);catalog={...body,revision:body.revision+1}}
      return r.fulfill({json:catalog});
    });
  }
  await mock(page);
  let importRequests=0;
  await page.route("**/api/catalog-import",r=>{
    importRequests++;
    expect(r.request().postDataJSON().pageSize).toBe(5);
    expect(r.request().postDataJSON().links).toEqual(["@canalinfantil"]);
    if(importRequests===2){
      expect(r.request().postDataJSON().playlistPage).toBe("NEXT");
      return r.fulfill({json:{messages:["Fim do canal"],drafts:[{url:entry.sourcePage,original:entry.title,title:entry.title,kind:"Filme",genre:"Animação",seriesTitle:"",season:1,episode:0,description:"",image:entry.image}]}});
    }
    return r.fulfill({json:{messages:["Vídeos do canal"],nextPlaylistPage:"NEXT",drafts:[{url:entry.sourcePage,original:"Filme infantil existente",title:"Título não deve alterar",kind:"Filme",genre:"Animação",seriesTitle:"",season:1,episode:0,description:"",image:entry.image},{url:"https://www.youtube.com/watch?v=bbbbbbbbbbb",original:"Desenho novo",title:"Desenho novo",kind:"Filme",genre:"Animação",seriesTitle:"",season:1,episode:0,description:"",image:"https://example.test/b.jpg"},{url:"https://www.youtube.com/watch?v=ccccccccccc",original:"Bloqueado",title:"Bloqueado",kind:"Filme",genre:"",seriesTitle:"",season:1,episode:0,description:"",image:entry.image,blocked:true}]}});
  });
  await page.route("**/api/catalog-tmdb?*",r=>r.fulfill({json:{matches:[]}}));
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
  await page.getByLabel("Chave de administração").fill(key);await page.getByRole("button",{name:"Abrir painel"}).click();
  await expect(page.getByRole("tab",{name:"Shorts Kids",exact:true})).toHaveCount(0);
  await page.getByRole("tab",{name:"Kids",exact:true}).click();
  const panel=page.getByRole("region",{name:"Administração Kids"});
  await expect(panel.getByRole("tab",{name:"Shorts Kids"})).toBeVisible();
  await panel.getByRole("tab",{name:"Adicionar conteúdo"}).click();
  await panel.getByLabel("Links dos vídeos").fill("@canalinfantil");
  await panel.getByLabel("Vídeos por análise").selectOption("5");
  await expect(panel.getByRole("button",{name:"Analisar vídeos do canal"})).toHaveCount(0);
  await panel.getByRole("button",{name:"Analisar links",exact:true}).click();
  await expect(panel.getByText("Vídeos do canal",{exact:true})).toBeVisible();
  expect(importRequests).toBe(1);
  await expect(panel.getByRole("button",{name:"Analisar próximos vídeos do canal"})).toBeDisabled();
  await panel.getByRole("button",{name:"Desmarcar todos"}).click();
  await expect(panel.getByRole("button",{name:"Analisar próximos vídeos do canal"})).toBeEnabled();
  await panel.getByRole("button",{name:"Selecionar disponíveis"}).click();
  await expect(panel.getByRole("group",{name:"Bloqueado"}).getByRole("checkbox")).toBeDisabled();
  await panel.getByLabel("Licença ou autorização do lote").fill("Conteúdos autorizados de teste");
  await panel.getByRole("button",{name:"Publicar selecionados no Kids"}).click();
  await expect.poll(()=>catalog.items.length).toBe(2);
  expect(catalog.items.every(x=>x.kidsApproved)).toBe(true);
  expect(catalog.items[0].title).toBe(entry.title);
  await panel.getByRole("button",{name:"Analisar próximos vídeos do canal"}).click();
  await expect(panel.getByText("Fim do canal")).toBeVisible();
  expect(importRequests).toBe(2);
  await expect(panel.getByRole("group",{name:entry.title}).getByRole("checkbox")).toBeDisabled();
  await expect(panel.getByRole("button",{name:"Publicar selecionados no Kids"})).toBeDisabled();
  await panel.getByRole("tab",{name:"Catálogo Kids"}).click();
  await expect(panel.getByText("Desenho novo",{exact:true})).toBeVisible();
  page.once("dialog",d=>d.accept());
  await panel.locator(".adm-kids-row").filter({hasText:entry.title}).getByRole("button",{name:"Retirar do Kids"}).click();
  await expect.poll(()=>catalog.items[0].kidsApproved).toBeUndefined();
  expect(catalog.items.length).toBe(2);
  await panel.getByLabel("Situação").selectOption("pending");
  await panel.locator(".adm-kids-row").filter({hasText:entry.title}).getByRole("button",{name:"Aprovar no Kids"}).click();
  await expect.poll(()=>catalog.items[0].kidsApproved).toBe(true);
  await panel.getByLabel("Situação").selectOption("approved");
  await panel.getByLabel("Selecionar Desenho novo").check();
  await panel.getByLabel("Categoria Kids",{exact:true}).selectOption("videos");
  await panel.getByRole("button",{name:"Aplicar categoria"}).click();
  await expect.poll(()=>catalog.items.find(item=>item.title==="Desenho novo").kidsCategory).toBe("videos");
  expect(catalog.items.find(item=>item.title==="Desenho novo").kidsApproved).toBe(true);
  const viewer=await browser.newPage();
  try{
    await mock(viewer);
    await viewer.addInitScript(id=>{localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));localStorage.setItem("velyon-active-profile",id);localStorage.setItem("velyon-kids-youtube","on");sessionStorage.setItem("velyon-profile-chosen","1")},kid);
    await viewer.goto("/");
    await expect(viewer.locator(".kids-home")).toContainText("Desenho novo");
  }finally{await viewer.close()}
});
