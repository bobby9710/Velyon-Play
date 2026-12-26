import {test,expect} from "@playwright/test";
const baseline=process.env.VELYON_BASELINE_URL;
const targets=[
  {name:"mobile",viewport:{width:390,height:844},tv:false},
  {name:"Smart TV",viewport:{width:1280,height:720},tv:true},
  {name:"Fire Stick",viewport:{width:960,height:540},tv:true,userAgent:"Mozilla/5.0 (Linux; Android 9; AFTMM) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"}
];
const fixture=total=>Array.from({length:total},(_,i)=>{
 const kind=i%5===0?"Filme":i%2===0?"Série":"Anime";
 return {id:"shared-comparison-"+i,title:"Comparison Fixture "+String(i).padStart(5,"0"),kind,genre:"Animação",
  description:"Fictional metadata only. ".repeat(42),image:"https://perf.invalid/cover/"+i+".jpg",
  stream:"https://perf.invalid/video/"+i+".mp4",sourcePage:"https://perf.invalid/video/"+i+".mp4",license:"Synthetic",
  addedAt:2000000000000+i,durationMinutes:90,audioLanguages:["pt-BR"],
  ...(kind!=="Filme"&&{seriesId:"shared-series-comparison-"+i,seriesTitle:"Comparison Fixture "+String(i).padStart(5,"0"),season:1,episode:1})};
});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function exercise(browser,device,url,version,total,mode){
 const context=await browser.newContext({viewport:device.viewport,userAgent:device.userAgent,serviceWorkers:"block",reducedMotion:"reduce"});
 const page=await context.newPage(),cdp=await context.newCDPSession(page);
 await cdp.send("Performance.enable");
 await cdp.send("Emulation.setCPUThrottlingRate",{rate:2});
 await page.addInitScript(()=>Object.defineProperty(navigator,"deviceMemory",{value:2,configurable:true}));
 const rows=fixture(total),metrics={requests:0,bytes:0,covers:0,scopedRequests:0};
 const reset=()=>Object.assign(metrics,{requests:0,bytes:0,covers:0,scopedRequests:0});
 await context.route("https://**",r=>r.abort());
 await context.route("https://perf.invalid/cover/**",r=>{
   metrics.covers++;return r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360"><rect width="240" height="360" fill="#223344"/></svg>'});
 });
 await context.route("**/api/catalog-shared**",async r=>{
   const query=new URL(r.request().url()).searchParams,kind=query.get("kind");
   const cursor=Number(query.get("cursor")||0);
   const scope=kind==="episodic"?rows.filter(x=>x.kind!=="Filme"):kind?rows.filter(x=>x.kind===kind):rows;
   const data=JSON.stringify({format:2,version:1,revision:77,items:scope.slice(cursor,cursor+200),settings:{},
     ...(version==="0.2.27"&&{scopedQueries:true,...(kind&&{kind})}),nextCursor:cursor+200<scope.length?String(cursor+200):null});
   metrics.requests++;metrics.bytes+=Buffer.byteLength(data);if(kind)metrics.scopedRequests++;
   await sleep(65);
   await r.fulfill({contentType:"application/json",body:data}).catch(()=>{});
 });
 const path=url+(device.tv?"/?tv=1":"/");
 const shelf=page.getByRole("region",{name:"Adicionados recentemente"}).locator(".home-poster").filter({hasText:"Comparison Fixture"}).first();
 const search=async value=>{
   await page.getByRole("button",{name:"Abrir pesquisa"}).click();
   await page.getByRole("textbox",{name:"Pesquisar no catálogo"}).fill(value);
   await expect(page.locator(".media-card").filter({hasText:value})).toBeVisible({timeout:120000});
 };
 const memory=async()=>{
   await cdp.send("HeapProfiler.collectGarbage");
   const {metrics}=await cdp.send("Performance.getMetrics");
   return Math.round(metrics.find(x=>x.name==="JSHeapUsedSize").value/1024);
 };
 try{
   const start=Date.now();
   await page.goto(path,{waitUntil:"domcontentloaded"});
   await expect(shelf).toBeVisible({timeout:120000});
   const firstMs=Date.now()-start;
   const firstRequests=metrics.requests;
   if(mode==="category"){
     // Open the category as soon as the first useful Home shelf is available.
     if(await page.getByRole("button",{name:"Abrir menu"}).isVisible())await page.getByRole("button",{name:"Abrir menu"}).click();
     if(version==="0.2.27"){
       await page.locator(".nav-item").filter({hasText:/^Catálogo$/}).click();
       await page.getByRole("navigation",{name:"Categorias do catálogo"}).getByRole("button",{name:"Filmes",exact:true}).click();
     }else await page.locator(".nav-item").filter({hasText:/^Filmes$/}).click();
     await page.getByRole("textbox",{name:"Buscar conteúdo"}).fill("Comparison Fixture");
     await expect(page.locator(".listing .media-card").filter({hasText:"Comparison Fixture"}).first()).toBeVisible({timeout:120000});
     // Compare transfer at the first useful category result, not after background sync.
     const categoryMs=Date.now()-start;
     const categoryMetrics={...metrics};
     await expect(page.getByText("Atualizando catálogo…",{exact:true})).toHaveCount(0,{timeout:120000});
     if(version==="0.2.27"){
       const completedRequests=metrics.requests;
       const filters=page.getByRole("navigation",{name:"Categorias do catálogo"});
       // Navigation intentionally clears the search; re-enter a fixture title
       // in each category so bundled titles cannot hide it beyond the first page.
       await filters.getByRole("button",{name:"Animes",exact:true}).click();
       await page.getByRole("textbox",{name:"Buscar conteúdo"}).fill("Comparison Fixture 00001");
       await expect(page.locator(".listing .media-card").filter({hasText:"Comparison Fixture 00001"})).toHaveCount(1);
       await filters.getByRole("button",{name:"Filmes",exact:true}).click();
       await page.getByRole("textbox",{name:"Buscar conteúdo"}).fill("Comparison Fixture 00000");
       await expect(page.locator(".listing .media-card").filter({hasText:"Comparison Fixture 00000"})).toHaveCount(1);
       expect(metrics.requests).toBe(completedRequests);
       expect(metrics.scopedRequests).toBe(0);
       expect(completedRequests).toBeLessThanOrEqual(Math.ceil(total/200)+2);
     }
     const heapKiB=await memory();
     const frames=await page.evaluate(async()=>{
       const times=[];let last=performance.now();
       for(let i=0;i<20;i++){
         window.scrollBy(0,60);
         await new Promise(requestAnimationFrame);
         const next=performance.now();times.push(next-last);last=next;
       }
       return Math.round(times.sort((a,b)=>a-b)[Math.floor(times.length*.95)]);
     });
     // Verify full search still finds a previously excluded anime/series.
     const last=String(total-1).padStart(5,"0");
     const searchStart=Date.now();await search("Comparison Fixture "+last);
     return {version,device:device.name,total,mode,firstMs,firstRequests,categoryMs,heapKiB,frameP95Ms:frames,fullSearchMs:Date.now()-searchStart,...categoryMetrics};
   }
   // Prime complete public revision, then measure same-tab reload.
   await search("Comparison Fixture "+String(total-1).padStart(5,"0"));
   const cold={...metrics};
   reset();
   const warmStart=Date.now();
   await page.reload({waitUntil:"domcontentloaded"});
   await expect(shelf).toBeVisible({timeout:120000});
   const warmFirstMs=Date.now()-warmStart;
   await search("Comparison Fixture "+String(total-1).padStart(5,"0"));
   const warmSearchMs=Date.now()-warmStart;
   if(version==="0.2.27")expect(metrics.requests).toBeLessThan(cold.requests);
   return {version,device:device.name,total,mode,firstMs,firstRequests,warmFirstMs,warmSearchMs,coldRequests:cold.requests,coldBytes:cold.bytes,heapKiB:await memory(),...metrics};
 }finally{await context.close()}
}
for(const device of targets)test("Compare 0.2.26 vs 0.2.27 — "+device.name,async({browser})=>{
 test.skip(!baseline,"Requires the pinned baseline build");
 test.setTimeout(300000);
 for(const [total,mode] of [[10000,"category"],[1316,"warm"]]){
   // Alternate version order for the smaller warm scenario.
   const versions=mode==="category"?["0.2.26","0.2.27"]:["0.2.27","0.2.26"];
   const results=[];
   for(const version of versions)results.push(await exercise(browser,device,version==="0.2.26"?baseline:"http://127.0.0.1:4173",version,total,mode));
   console.log("PERF_COMPARE "+JSON.stringify(results));
   const before=results.find(x=>x.version==="0.2.26"),after=results.find(x=>x.version==="0.2.27");
   // Transfer gates compare first usable category or warm reload; timings/heap are diagnostic.
   expect(after.bytes).toBeLessThan(before.bytes);
 }
});
