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
  await page.getByRole("button",{name:"Canais",exact:true}).click();
  const scope=page.getByLabel("Lista de canais");
  await scope.selectOption("rs");
  await expect(page.locator(".media-card").filter({hasText:"TV Assembleia RS"})).toBeVisible();
  await scope.selectOption("official");
  await expect(page.locator(".official-channel-card")).toHaveCount(officialStations.length);
  for(const s of officialStations){
    const card=page.locator(".official-channel-card.official-"+s.id);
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
  await expect(page.locator(".player-overlay video").or(page.getByText("Canal indisponível no momento.",{exact:true}))).toBeVisible();
  await expect(page.locator(".player-overlay iframe")).toHaveCount(0);
 });
}

test("TV compact filters and automatic high quality logo safely fall back",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route("https://**",r=>r.abort());
 await page.route("**/api/music?channelLogos=1&*",r=>r.fulfill({json:{logos:{"tvers.br@sd":["https://logos.test/broken.svg","https://logos.test/tve-hd.svg"], "tvers.br":["https://logos.test/broken.svg","https://logos.test/tve-hd.svg"]}}}));
 await page.route("https://logos.test/broken.svg",r=>r.fulfill({status:404}));
 await page.route("https://logos.test/tve-hd.svg",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="512" height="256"><rect width="512" height="256" fill="teal"/></svg>'}));
 await page.goto("/");
 await page.getByRole("button",{name:"Abrir menu"}).click();
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("official");
 await expect(page.locator(".live-browser-toolbar")).toBeVisible();
 const box=await page.locator(".live-browser-toolbar").boundingBox();
 expect(box.height).toBeLessThanOrEqual(100);
 await expect(page.getByText("Guia de programação (EPG)",{exact:true})).toHaveCount(0);
 const tve=page.getByRole("button",{name:"Assistir TVE RS",exact:true});
 await expect(tve.locator("img")).toHaveAttribute("src","https://logos.test/tve-hd.svg");
 await expect.poll(()=>tve.locator("img").evaluate(img=>img.naturalWidth)).toBe(512);
 await page.getByRole("button",{name:"Canais",exact:true}).click();
 await expect(page.locator(".official-channel-card").filter({hasText:"TVE RS"}).locator("img")).toHaveAttribute("src","https://logos.test/tve-hd.svg");
});

test("audited IPTV scope only shows the source fingerprint confirmed by the audit",async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.route("https://iptv-org.github.io/iptv/countries/br.m3u",r=>r.fulfill({contentType:"text/plain",body:'#EXTM3U\n#EXTINF:-1 tvg-id="TVPetropolis.br@HD",TV Petropolis altered\nhttps://unknown.test/changed.m3u8\n#EXTINF:-1 tvg-id="TVLatinaSat.br@HD",TV LatinaSat\nhttps://www.latinasat.com.br/hls/live/stream/index.m3u8'}));
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByRole("button",{name:"Canais",exact:true}).click();
 await page.getByLabel("Lista de canais").selectOption("audited");
 await expect(page.locator(".official-latinasat")).toBeVisible();
 await expect(page.locator(".media-card").filter({hasText:"TV Petropolis altered"})).toHaveCount(0);
});
