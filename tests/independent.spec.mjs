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

test("oculta prateleira curta e limita a três avanços em falhas consecutivas",async({page})=>{
  const songs=Array.from({length:6},(_,i)=>({id:"jamendo:"+(100+i),title:"Faixa "+i,artist:"Grupo "+i,thumbnail:"/favicon.svg"}));
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",r=>r.fulfill({json:{tracks:[]}}));
  await page.route("**/api/catalog/trending?*",r=>r.fulfill({json:songs}));
  await page.route("**/api/catalog/new?*",r=>r.fulfill({json:songs.slice(0,5).map(s=>({...s,id:s.id+"9"}))}));
  const attempts=[];
  await page.route("**/api/catalog/stream?*",r=>{attempts.push(new URL(r.request().url()).searchParams.get("id"));return r.fulfill({status:502})});
  await page.goto("/");
  await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  await page.getByRole("button",{name:"Tocar Faixa 0",exact:true}).click();
  await expect(page.getByText("Lançamentos independentes")).toHaveCount(0);
  await expect(page.locator(".vm-mini__error")).toContainText("tentar novamente",{timeout:7000});
  expect([...new Set(attempts)]).toEqual(["100","101","102","103"]);
  await page.locator(".vm-mini__play").click();
  await expect.poll(()=>attempts.filter(n=>n==="103").length).toBeGreaterThan(1);
  await page.getByLabel("Fechar miniplayer de música").click();
  await page.waitForTimeout(950);
  expect(attempts).not.toContain("104");
});
