import {test,expect} from "@playwright/test";

const items=Array.from({length:10000},(_,i)=>({
  id:"shared-discovery-"+i,title:"Discovery Fixture "+String(i).padStart(5,"0"),kind:"Filme",genre:"Animação",description:"Exclusivamente fictício",
  image:"https://example.invalid/cover/"+i+".jpg",stream:"https://example.invalid/video/"+i+".mp4",sourcePage:"https://example.invalid/video/"+i+".mp4",
  license:"Fixture sintética",addedAt:i,audioLanguages:["pt-BR"]
}));
test("Discovery carrega uma busca global e pagina sem baixar todo o catálogo",async({page})=>{
  test.setTimeout(60000);
  let release;const gate=new Promise(r=>release=r);let searchCalls=0,fullCalls=0;
  await page.route("https://**",r=>r.abort());
  await page.route("**/api/catalog-shared**",async route=>{
    const p=new URL(route.request().url()).searchParams;
    if(p.has("search")){
      searchCalls++;
      const term=p.get("search"),i=Number(p.get("cursor")||0);
      const found=term==="discovrey 09999"?[items[9999]]:term==="Discovery Fixture"?items:[];
      return route.fulfill({json:{search:1,revision:77,total:found.length,items:found.slice(i,i+48),nextCursor:i+48<found.length?String(i+48):null}}).catch(()=>{});
    }
    fullCalls++;const i=Number(p.get("cursor")||0);
    if(i>0)await gate;
    return route.fulfill({json:{format:2,version:1,revision:77,items:items.slice(i,i+200),settings:{},scopedQueries:true,searchQueries:true,...(p.has("kind")&&{kind:p.get("kind")}),nextCursor:i+200<items.length?String(i+200):null}}).catch(()=>{});
  });
  try{
    await page.goto("/");
    await expect(page.getByRole("region",{name:"Adicionados recentemente"}).locator(".home-poster").filter({hasText:"Discovery Fixture"}).first()).toBeVisible({timeout:15000});
    await page.getByRole("button",{name:"Abrir pesquisa"}).click();
    const input=page.getByRole("textbox",{name:"Pesquisar no catálogo"});
    await input.fill("discovrey 09999");
    await expect(page.locator(".media-card").filter({hasText:"Discovery Fixture 09999"})).toBeVisible({timeout:15000});
    expect(searchCalls).toBeGreaterThan(0);
    expect(fullCalls).toBeLessThan(10);
    await input.fill("Discovery Fixture");
    await expect(page.locator(".media-card").filter({hasText:"Discovery Fixture 00000"})).toBeVisible();
    await page.getByRole("button",{name:"Carregar mais títulos"}).click();
    await expect(page.locator(".media-card").filter({hasText:"Discovery Fixture 00048"})).toBeVisible();
    expect(fullCalls).toBeLessThan(10);
  }finally{release()}
});
