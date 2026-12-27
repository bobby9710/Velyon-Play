import {test,expect} from "@playwright/test";

const total=10000, size=200;
const items=Array.from({length:total},(_,i)=>({
  id:"shared-perf-"+i,title:"Performance Fixture "+String(i).padStart(5,"0"),
  kind:"Filme",genre:"Animação",description:"Fictional metadata. ".repeat(50),
  image:"https://perf.invalid/cover/"+i+".jpg",stream:"https://perf.invalid/video/"+i+".mp4",
  sourcePage:"https://perf.invalid/video/"+i+".mp4",license:"Synthetic fixture",addedAt:2000000000000+i,
  durationMinutes:90,audioLanguages:["pt-BR"]
}));
const targets=[
  {name:"mobile",viewport:{width:390,height:844},tv:false},
  {name:"Smart TV",viewport:{width:1280,height:720},tv:true},
  {name:"Fire Stick (web simulation)",viewport:{width:960,height:540},tv:true,
   userAgent:"Mozilla/5.0 (Linux; Android 9; AFTMM) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"}
];
for(const device of targets)test("10k progressive catalog - "+device.name,async({browser})=>{
  test.setTimeout(90000);
  const context=await browser.newContext({viewport:device.viewport,userAgent:device.userAgent,serviceWorkers:"block",
    reducedMotion:"reduce",baseURL:"http://127.0.0.1:4173"});
  const page=await context.newPage();
  let release;const gate=new Promise(r=>release=r);
  let pageRequests=0,images=0;
  await page.route("https://**",route=>route.abort());
  await page.route("https://perf.invalid/cover/**",route=>{
    images++;
    return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360"><rect width="240" height="360" fill="#223344"/></svg>'});
  });
  await page.route("**/api/catalog-shared**",async route=>{
    const cursor=Number(new URL(route.request().url()).searchParams.get("cursor")||0);
    pageRequests++;
    if(cursor>0)await gate;
    await route.fulfill({json:{format:2,version:1,revision:77,items:items.slice(cursor,cursor+size),
      settings:{},nextCursor:cursor+size<total?String(cursor+size):null}});
  });
  const start=Date.now();
  try{
    await page.goto(device.tv?"/?tv=1":"/",{waitUntil:"domcontentloaded"});
    await expect(page.getByRole("region",{name:"Adicionados recentemente"}).locator(".home-poster").filter({hasText:"Performance Fixture"}).first()).toBeVisible({timeout:15000});
    expect(pageRequests).toBeLessThanOrEqual(4); // blocked after first page (StrictMode may issue 2 requests)
    const firstVisible=Date.now()-start;
    expect(await page.locator("img[src*='perf.invalid/cover/']").count()).toBeLessThan(40);
    release();
    await page.getByRole("button",{name:"Abrir pesquisa"}).click();
    await page.getByRole("textbox",{name:"Pesquisar no catálogo"}).fill("Performance Fixture 09999");
    await expect(page.locator(".media-card").filter({hasText:"Performance Fixture 09999"})).toBeVisible({timeout:60000});
    expect(pageRequests).toBeGreaterThanOrEqual(50);
    const full=Date.now()-start;
    await page.getByRole("textbox",{name:"Pesquisar no catálogo"}).fill("Performance Fixture");
    await expect(page.locator(".media-card")).toHaveCount(device.tv?24:48);
    const first=page.locator(".media-card").first();
    if(device.tv){
      await first.focus();
      await page.keyboard.press("ArrowRight");
      await expect(page.locator(".media-card:focus")).not.toHaveCount(0);
    }
    expect(await page.locator(".media-card img[src*='perf.invalid/cover/']").count()).toBeLessThan(device.tv?24:48);
    console.log(JSON.stringify({device:device.name,firstVisibleMs:firstVisible,fullSearchMs:full,pageRequests,coverRequests:images,initialCards:device.tv?24:48}));
  }finally{release();await context.close()}
});
