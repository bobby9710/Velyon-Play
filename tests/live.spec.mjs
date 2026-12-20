import {test,expect} from "@playwright/test";
for(const mode of ["desktop","mobile","tv"]){
 test("Live: fontes oficiais, filtros e troca de canal — "+mode,async({page})=>{
  if(mode==="mobile")await page.setViewportSize({width:390,height:844});
  const calls=[];
  await page.route("https://**",r=>r.abort());
  await page.route("**/api/guardian?station=*",r=>{
   const station=new URL(r.request().url()).searchParams.get("station");calls.push(station);
   return r.fulfill({json:station==="cnn-brasil"?{state:"available",videoId:"abcdefghijk",checkedAt:Date.now()}:{state:"offline",checkedAt:Date.now()}});
  });
  if(mode==="tv")await page.addInitScript(()=>{window.tizen={}});
  await page.goto("/");
  if(mode==="mobile")await page.getByRole("navigation",{name:"Navegação principal"}).getByRole("button",{name:"TV",exact:true}).click();
  else await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
  if(mode==="tv")await page.getByRole("button",{name:"Canais",exact:true}).click();
  const scope=page.getByLabel("Lista de canais");
  await scope.selectOption("rs");
  await expect(page.locator(".media-card").filter({hasText:"TV Câmara Porto Alegre"})).toBeVisible();
  await expect(page.locator(".media-card").filter({hasText:"TV Assembleia RS"})).toBeVisible();
  await scope.selectOption("official");
  await page.getByLabel("Categoria de canal").selectOption("Notícias");
  await expect(page.locator(".media-card").filter({hasText:"CNN Brasil"})).toBeVisible();
  await expect(page.locator(".media-card").filter({hasText:"Discovery"})).toHaveCount(0);
  expect(calls).toEqual([]);
  await page.locator(".media-card").filter({hasText:"CNN Brasil"}).click();
  await expect(page.locator(".player-overlay iframe")).toHaveAttribute("src",/abcdefghijk/);
  await page.getByRole("button",{name:"Próximo canal"}).click({force:true});
  await expect(page.getByText("Nenhuma transmissão oficial disponível agora")).toBeVisible();
  await expect(page.getByRole("link",{name:"Abrir fonte oficial"})).toBeVisible();
  await page.getByRole("button",{name:"Canal anterior"}).click();
  await expect(page.locator(".player-overlay iframe")).toHaveAttribute("src",/abcdefghijk/);
  expect(calls).toEqual(["cnn-brasil","sbt-news","cnn-brasil"]);
 });
}
