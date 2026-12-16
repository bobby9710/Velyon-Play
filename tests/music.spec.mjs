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
  await panel.getByRole("button",{name:"Rock",exact:true}).click();
  await expect(panel.getByText("Rock músicas Brasil")).toBeVisible();
  await panel.getByRole("searchbox").fill("Cantor");
  await panel.getByText("Cantor",{exact:true}).click();
  expect(queries).toEqual(["","Rock músicas Brasil","Cantor"]);
  await page.getByText("Minimizar música").click();
  await page.locator("#app-sidebar").getByRole("button",{name:"Início",exact:true}).click();
  await expect(page.locator(".music-dock iframe")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>!!window.documentPictureInPicture)).toBe(true);
  await page.getByLabel("Abrir janela flutuante").click();
  await expect.poll(()=>page.evaluate(()=>window.documentPictureInPicture.window?.document.querySelector("iframe")?.src)).toContain("embed/abcdefghijk");
  await expect(page.locator(".music-dock")).toHaveCount(0);
});
