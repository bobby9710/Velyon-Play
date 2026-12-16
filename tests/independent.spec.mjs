import {test,expect} from "@playwright/test";
import {execFileSync} from "node:child_process";
test("Audius e Jamendo compartilham busca, biblioteca e fila de áudio",async({page})=>{
  const songs=[{id:"audius:ZY42",title:"Luz",artist:"Banda",thumbnail:"",creditUrl:"https://audius.co/banda/luz"},
    {id:"jamendo:45",title:"Sol",artist:"Grupo",thumbnail:"",creditUrl:"https://www.jamendo.com/track/45"}];
  const wav=execFileSync("ffmpeg",["-loglevel","error","-f","lavfi","-i","sine=frequency=330:duration=20","-ar","8000","-f","wav","pipe:1"]);
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",r=>r.fulfill({json:{tracks:[]}}));
  await page.route("**/api/catalog/**",r=>r.fulfill({json:songs}));
  for(const url of ["**/api/catalog/stream?id=45","https://api.audius.co/v1/tracks/ZY42/stream?*"])
    await page.route(url,r=>r.fulfill({contentType:"audio/wav",body:wav}));
  await page.goto("/");
  const nav=name=>page.locator("#app-sidebar").getByRole("button",{name,exact:true}).click();
  await nav("Música");
  await page.getByLabel("Buscar música, artista ou álbum").fill("Banda");
  await page.getByRole("tab",{name:"Catálogo livre"}).click();
  await page.locator(".vm-results").getByLabel("Salvar na biblioteca").first().click();
  await page.getByRole("button",{name:"Tocar Luz"}).click();
  const audio=page.locator(".music-dock audio");
  await expect.poll(()=>audio.evaluate(a=>a.currentTime)).toBeGreaterThan(0);
  await nav("Início");
  await page.locator(".music-dock").getByText("Próxima").click();
  await expect(audio).toHaveAttribute("src",/stream\?id=45/);
  await expect.poll(()=>audio.evaluate(a=>a.currentTime)).toBeGreaterThan(0);
  await page.locator(".music-dock").getByText("Anterior").click();
  await expect(audio).toHaveAttribute("src",/audius/);
  await nav("Música");
  await expect(page.locator(".vm-library").getByText("Luz")).toBeVisible();
});
