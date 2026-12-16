import {test,expect} from "@playwright/test";
test("busca música, minimiza e transfere o clipe para PiP",async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  const queries=[];
  await page.route("**/api/music?*",r=>{
    const q=new URL(r.request().url()).searchParams.get("q");
    queries.push(q);
    return r.fulfill({json:{tracks:[{id:"abcdefghijk",title:q||"Em destaque",artist:"Banda"}]}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  const panel=page.getByRole("region",{name:"Explorar no YouTube"});
  await expect(panel.getByText("Em destaque")).toBeVisible();
  await panel.getByRole("tab",{name:"Rock",exact:true}).click();
  await expect(panel.getByText("Rock músicas Brasil")).toBeVisible();
  await panel.getByRole("searchbox").fill("Cantor");
  await panel.getByRole("button",{name:"Tocar Cantor",exact:true}).click();
  expect(queries).toEqual(["","Rock músicas Brasil","Cantor"]);
  await page.getByText("Minimizar música").click();
  await page.locator("#app-sidebar").getByRole("button",{name:"Início",exact:true}).click();
  await expect(page.locator(".music-dock iframe")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>!!window.documentPictureInPicture)).toBe(true);
  await page.getByLabel("Abrir janela flutuante").click();
  await expect.poll(()=>page.evaluate(()=>window.documentPictureInPicture.window?.document.querySelector("iframe")?.src)).toContain("embed/abcdefghijk");
  await expect(page.locator(".music-dock")).toHaveCount(0);
});

test("biblioteca musical salva, filtra e remove no celular",async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",r=>r.fulfill({json:{tracks:[{id:"abcdefghijk",title:"Banda - Amanhecer (Oficial)",artist:"Banda"}]}}));
  async function open(){
    await page.goto("/");
    await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  }
  await open();
  await page.setViewportSize({width:390,height:820});
  await page.locator(".vm-shelf").getByLabel(/Mais opções/).first().click();
  await page.getByText("Salvar na biblioteca").click();
  const library=page.locator(".vm-library");
  await expect(library.getByText("Amanhecer",{exact:true})).toBeVisible();
  expect(await page.locator(".vm-music").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2);
  await page.setViewportSize({width:1280,height:800});
  await open();
  await library.getByLabel("Buscar na biblioteca").fill("Banda");
  await library.getByLabel(/Mais opções de Banda/).click();
  await page.getByText("Remover da biblioteca").click();
  await expect(library.getByText("Amanhecer",{exact:true})).toHaveCount(0);
});
