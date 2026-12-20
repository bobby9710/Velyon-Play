import {test,expect} from "@playwright/test";
test("Guardian shows health, alerts, link results and read-only catalog revalidation",async({page})=>{
  const item={id:"shared-fixture",title:"Vídeo autorizado",kind:"Filme",genre:"Drama",description:"Sinopse",image:"https://example.test/img.jpg",sourcePage:"https://www.youtube.com/watch?v=abcdefghijk",youtubeId:"abcdefghijk",license:"Teste",kidsApproved:true};
  let broken=false;const methods=[];
  await page.route("https://**",r=>r.abort());
  await page.route("**/android-update.json",r=>r.fulfill({json:{version:"0.2.33",files:[{path:"index.html"},{path:"assets/index-test.js"}]}}));
  await page.route("**/api/catalog-shared",r=>{
    methods.push(r.request().method());
    if(broken&&!r.request().headers().authorization)return r.fulfill({status:503});
    return r.fulfill({json:{version:1,revision:3,items:[item]}});
  });
  await page.route("**/api/guardian",r=>{
    expect(r.request().headers().authorization).toBe("Bearer fixture");
    expect(r.request().postDataJSON()).toEqual({ids:["abcdefghijk"]});
    return r.fulfill({json:{rows:[{id:"abcdefghijk",state:"unavailable",detail:"Vídeo não encontrado pelo provedor"}]}});
  });
  await page.addInitScript(()=>localStorage.setItem("velyon-playback-metrics",JSON.stringify([{kind:"falha",source:"media.example.test"},{kind:"falha",source:"media.example.test"},{kind:"falha",source:"media.example.test"}])));
  await page.goto("/");
  await page.locator("#app-sidebar").getByRole("button",{name:"Admin",exact:true}).click();
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Guardian",exact:true}).click();
  const guardian=page.getByRole("region",{name:"Velyon Guardian"});
  await expect(guardian).toBeVisible();
  await expect(page.getByText("Versão 0.2.33 acessível")).toBeVisible();
  await expect(page.getByText("Revisão 3 acessível")).toBeVisible();
  await expect(guardian.getByText("media.example.test",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Revalidar catálogo"}).click();
  await expect(page.getByText("Revisão relida da API, sem alterações")).toBeVisible();
  await page.getByRole("checkbox",{name:"Vídeo autorizado"}).check();
  await page.getByRole("button",{name:"Verificar selecionados (1/8)"}).click();
  await expect(page.getByText("Vídeo não encontrado pelo provedor")).toBeVisible();
  broken=true;
  await page.getByRole("button",{name:"Verificar agora"}).click();
  await expect(page.getByText("Resposta não confirmada")).toBeVisible();
  expect(methods.every(m=>m==="GET")).toBe(true);
  await page.setViewportSize({width:375,height:812});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
