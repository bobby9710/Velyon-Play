import {test,expect} from "@playwright/test";
import {officialStations,channelCategories} from "../src/officialLive.ts";
for(const mode of ["desktop","mobile","tv"]){
 test("Live: fontes oficiais confirmadas, logotipos e filtros — "+mode,async({page})=>{
  if(mode==="mobile")await page.setViewportSize({width:390,height:844});
  await page.route("https://**",r=>r.abort());
  if(mode==="tv")await page.addInitScript(()=>{window.tizen={}});
  await page.goto("/");
  if(mode==="mobile")await page.getByRole("button",{name:"Abrir menu"}).click();
  await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
  if(mode==="tv")await page.getByRole("button",{name:"Canais",exact:true}).click();
  const scope=page.getByLabel("Lista de canais");
  await scope.selectOption("rs");
  await expect(page.locator(".media-card").filter({hasText:"TV Assembleia RS"})).toBeVisible();
  await scope.selectOption("official");
  await expect(page.locator(".official-channel-card")).toHaveCount(officialStations.length);
  for(const s of officialStations){
    const card=page.locator(".official-channel-card").filter({hasText:s.title});
    await card.scrollIntoViewIfNeeded();
    await expect.poll(async()=>card.locator("img").evaluate(img=>img.complete&&img.naturalWidth>0&&img.src.includes("/assets/live/"))).toBe(true);
  }
  await expect(page.locator(".official-assembleia-rs img")).toHaveCSS("background-color","rgb(243, 243, 246)");
  await expect(page.locator(".official-tv-brasil img")).toHaveCSS("background-color","rgb(243, 243, 246)");
  await page.getByLabel("Categoria de canal").selectOption("Notícias");
  await expect(page.locator(".official-channel-card")).toHaveCount(officialStations.filter(s=>channelCategories({genre:s.genre,officialLiveId:s.id}).includes("Notícias")).length);
  await expect(page.locator(".official-channel-card").filter({hasText:"Canal Gov"})).toBeVisible();
  for(const genre of ["Filmes","Séries","Desenhos","Esportes"]){
    await page.getByLabel("Categoria de canal").selectOption(genre);
    await expect(page.locator(".official-channel-card")).toHaveCount(officialStations.filter(s=>channelCategories({genre:s.genre,officialLiveId:s.id}).includes(genre)).length);
  }
  await page.getByLabel("Categoria de canal").selectOption("Todos");
  await page.locator(".official-channel-card").filter({hasText:"TV Assembleia RS"}).click();
  // External network is intentionally blocked in this deterministic interface test.
  await expect(page.locator(".player-overlay video").or(page.getByText("Transmissão indisponível no momento.",{exact:true}))).toBeVisible();
  await expect(page.locator(".player-overlay iframe")).toHaveCount(0);
 });
}
