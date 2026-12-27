import {test,expect} from "@playwright/test";
test.use({serviceWorkers:"block"});
const items=Array.from({length:18},(_,i)=>({
  id:"shared-reliability-"+i,title:"Reliability Fixture "+i,kind:"Filme",genre:"Drama",
  description:"Conteúdo fictício",durationMinutes:90,addedAt:i,license:"Fixture sintética",
  image:"https://example.invalid/cover/"+i+".jpg",stream:"https://example.invalid/video/"+i+".mp4",
  sourcePage:"https://example.invalid/video/"+i+".mp4"
}));
const catalog={version:1,revision:1,items};
test.beforeEach(async({page})=>{
  await page.route("https://**",r=>r.abort());
  await page.emulateMedia({reducedMotion:"reduce"});
});
test("interesses compactos, painel sob demanda e barras invisíveis sem bloquear rolagem",async({page})=>{
  await page.setViewportSize({width:1280,height:720});
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:catalog}));
  await page.goto("/");
  const region=page.getByRole("region",{name:"Meus interesses"});
  const button=region.getByRole("button",{name:"Meus interesses"});
  await expect(button).toBeVisible();
  expect((await region.boundingBox()).height).toBeLessThanOrEqual(44);
  await expect(region.getByRole("heading")).toHaveCount(0);
  await button.click();
  await expect(region.getByRole("heading",{name:"Gêneros preferidos"})).toBeVisible();
  const genre=region.getByRole("button",{name:"Drama",exact:true});
  await genre.click();
  await expect(genre).toHaveAttribute("aria-pressed","true");
  await button.click();
  await expect(genre).toHaveCount(0);
  const hidden=await page.evaluate(()=>[document.documentElement,document.querySelector(".sidebar nav"),document.querySelector(".poster-track")].map(el=>getComputedStyle(el).scrollbarWidth));
  expect(hidden).toEqual(["none","none","none"]);
  const rail=page.locator(".poster-track").first();
  expect(await rail.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  await rail.evaluate(el=>el.scrollLeft=400);
  await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  await page.evaluate(()=>window.scrollTo(0,500));
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(0);
  await page.locator("#app-sidebar").getByRole("button",{name:"TV ao Vivo",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"Buscar canal"})).toBeVisible();
  expect(await page.evaluate(()=>getComputedStyle(document.documentElement).scrollbarWidth)).toBe("none");
});
test("falha de leitura permite nova tentativa, sem recarregar e sem gravações",async({page})=>{
  let fail=true,reads=0,writes=0;
  await page.route("**/api/catalog-shared",r=>{
    if(r.request().method()!=="GET"){writes++;return r.fulfill({status:500});}
    reads++;
    return fail?r.fulfill({status:503,json:{error:"Fixture offline"}}):r.fulfill({json:catalog});
  });
  await page.goto("/");
  const retry=page.getByRole("button",{name:"Tentar novamente",exact:true});
  await expect(retry).toBeVisible();
  const before=reads;
  fail=false;
  await retry.click();
  await expect(page.locator(".home-poster").filter({hasText:"Reliability Fixture"}).first()).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(reads).toBeGreaterThan(before);
  expect(writes).toBe(0);
  await page.locator("#app-sidebar").getByRole("button",{name:"Configurações",exact:true}).click();
  await page.getByRole("button",{name:"Diagnóstico",exact:true}).click();
  await page.getByText("Monitoramento de fontes",{exact:true}).click();
  const health=page.getByRole("region",{name:"Saúde do catálogo"});
  await expect(health).toContainText("1 falha");
  await expect(health).toContainText(/carregamentos? concluídos?/);
  await expect(health).toContainText("Última tentativa: Concluída");
});
test("retorno da conexão repete leitura com falha uma vez, sem retry infinito",async({page})=>{
  let fail=true,reads=0;
  await page.route("**/api/catalog-shared",r=>{reads++;return fail?r.fulfill({status:503,json:{error:"Offline"}}):r.fulfill({json:catalog});});
  await page.goto("/");
  const retry=page.getByRole("button",{name:"Tentar novamente",exact:true});
  await expect(retry).toBeVisible();
  const before=reads;
  await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await expect.poll(()=>reads).toBe(before+1);
  await expect(retry).toBeVisible();
  fail=false;
  await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await expect(page.locator(".home-poster").filter({hasText:"Reliability Fixture"}).first()).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(reads).toBe(before+2);
});
test("erro de renderização de módulo tem tela de recuperação e retorna após reabrir",async({page})=>{
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:catalog}));
  const chunk=/\/assets\/DiscoveryInterests-[^/]+\.js(?:\?.*)?$/;
  let intercepted=0;
  await page.route(chunk,r=>{
    intercepted++;
    return r.fulfill({contentType:"application/javascript",headers:{"cache-control":"no-store"},body:'export default function BrokenInterests(){throw new Error("Fixture: renderização indisponível");}'});
  });
  await page.goto("/");
  const reopen=page.getByRole("button",{name:"Reabrir aplicativo",exact:true});
  await expect.poll(()=>intercepted,{timeout:15000}).toBeGreaterThan(0);
  await expect(reopen).toBeVisible({timeout:15000});
  await page.unroute(chunk);
  await reopen.click();
  await expect(page.getByRole("button",{name:"Meus interesses",exact:true})).toBeVisible();
});

test("atalhos compactos navegam para as categorias e retornam ao início",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:catalog}));
  await page.goto("/");
  const shortcuts=page.getByRole("navigation",{name:"Atalhos de categorias"});
  await expect(shortcuts.getByRole("button")).toHaveCount(9);
  await expect(page.getByRole("button",{name:"Meus interesses",exact:true})).toBeVisible();
  const quickbar=page.locator(".home-quickbar");
  expect((await quickbar.boundingBox()).height).toBeLessThanOrEqual(50);
  await shortcuts.getByRole("button",{name:"Abrir categoria Filmes",exact:true}).click();
  await expect(page.locator("main h1")).toHaveText("Catálogo");
  await expect(page.getByRole("navigation",{name:"Categorias do catálogo"}).getByRole("button",{name:"Filmes",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.keyboard.press("Escape");
  await expect(shortcuts).toBeVisible();
  await shortcuts.getByRole("button",{name:"Abrir categoria TV ao Vivo",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"Buscar canal"})).toBeVisible();
});
test("atalhos em celular deslizam sem barra e permitem alcançar todas as categorias",async({page})=>{
  await page.setViewportSize({width:360,height:740});
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:catalog}));
  await page.goto("/");
  const shortcuts=page.getByRole("navigation",{name:"Atalhos de categorias"});
  await expect(shortcuts).toBeVisible();
  expect(await shortcuts.evaluate(el=>el.scrollWidth>el.clientWidth&&getComputedStyle(el).scrollbarWidth==="none")).toBe(true);
  const last=shortcuts.getByRole("button",{name:"Abrir categoria Shorts",exact:true});
  await last.scrollIntoViewIfNeeded();
  await expect.poll(()=>shortcuts.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  await expect(last).toBeInViewport();
  await last.click();
  await expect(shortcuts).toHaveCount(0);
});
test("atalhos TV são focáveis e acionáveis por controle remoto",async({page})=>{
  await page.setViewportSize({width:1280,height:720});
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:catalog}));
  await page.goto("/?tv=1");
  const shortcuts=page.getByRole("navigation",{name:"Atalhos de categorias"});
  const first=shortcuts.getByRole("button",{name:"Abrir categoria Filmes",exact:true});
  await first.focus();
  await expect(first).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(shortcuts.getByRole("button",{name:"Abrir categoria Séries",exact:true})).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main h1")).toHaveText("Catálogo");
  await expect(page.getByRole("navigation",{name:"Categorias do catálogo"}).getByRole("button",{name:"Séries",exact:true})).toHaveAttribute("aria-pressed","true");
});
