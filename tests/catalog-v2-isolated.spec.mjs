import {test,expect} from "@playwright/test";
import {MongoClient} from "mongodb";
import {randomUUID} from "node:crypto";
import {CatalogStore} from "../scripts/catalog-store.ts";
import {parseSharedCatalog} from "../src/sharedCatalog.ts";
import {createHandler} from "../api/catalog-shared.ts";

const uri=process.env.VELYON_TEST_MONGO_URI;
test("Catalog v2 browser + real fixture MongoDB: 10k, Kids approval, shelves and second session",async({page,browser})=>{
  test.skip(!uri,"Dedicated MongoDB replica set required");
  test.setTimeout(180000);
  expect(uri).toBe("mongodb://127.0.0.1:27817/?replicaSet=velyon_fixture&directConnection=true");
  const client=new MongoClient(uri,{ignoreUndefined:true,serverSelectionTimeoutMS:10000});
  const db=client.db("velyon_catalog_browser_"+randomUUID().replaceAll("-",""));
  const scope="catalog-development",key="fixture-admin-key-with-32-characters";
  const store=new CatalogStore(client,db,scope);
  const item=i=>({id:"shared-browser-"+i,title:"Filme fictício número "+i,kind:"Filme",genre:"Animação",
    description:"Sinopse exclusivamente fictícia. ".repeat(45),image:"https://example.invalid/capas/"+i+".jpg",
    stream:"https://example.invalid/videos/"+i+".mp4",sourcePage:"https://example.invalid/videos/"+i+".mp4",license:"Fixture",audioLanguages:["pt-BR"],
    metadataSources:["TMDB"],addedAt:i});
  const original=parseSharedCatalog({version:1,revision:1,items:Array.from({length:1000},(_,i)=>item(i))});
  const changes=[],pageCounts={public:0,admin:0};
  let viewer;
  const before={...process.env};
  Object.assign(process.env,{VELYON_MONGODB_URI:uri,VELYON_CATALOG_ADMIN_KEY:key,VELYON_DRIVE_PUBLIC:"0"});
  const handler=createHandler(()=>{throw Error("Legacy adapter not expected")},()=>store);
  async function wire(target){
    // Only the real API handler receives fixture requests; block external sources.
    await target.route("https://**",r=>r.abort());
    await target.route("**/api/catalog-shared**",async route=>{
      const req=route.request(),method=req.method(),headers=req.headers();
      let status=200,body,outputHeaders={};
      if(method==="GET"){
        expect(headers.accept).toBe("application/json; velyon-catalog=2");
        pageCounts[headers.authorization?"admin":"public"]++;
      }
      if(method==="POST")changes.push(req.postDataJSON());
      await handler({method,headers,url:new URL(req.url()).pathname+new URL(req.url()).search,body:req.postData()??undefined},{
        setHeader(name,value){outputHeaders[name]=value},status(code){status=code;return this},json(v){body=JSON.stringify(v)},end(){}
      });
      await route.fulfill({status,headers:{...outputHeaders,"content-type":"application/json"},body:body??""});
    });
  }
  try{
    await db.collection("shared_catalogs").insertOne({...original,_id:scope});
    await store.ensureIndexes();
    await store.transaction(s=>store.migrate(s,true));
    await store.transaction(async s=>{
      const prior=await store.read(s);
      const next=parseSharedCatalog({...prior.catalog,revision:2,items:[...prior.catalog.items,...Array.from({length:9000},(_,i)=>item(i+1000))]});
      await store.save(s,prior,next);
    });
    const entries=db.collection("shared_catalog_v2_entries");
    const untouched=await entries.findOne({scope,key:"shared-browser-0"});
    const last=item(9999);
    await wire(page);await page.goto("/");
    await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
    await page.getByLabel("Chave de administração").fill(key);
    await page.getByRole("button",{name:"Abrir painel"}).click();
    await expect(page.getByText("Catálogo compartilhado · Revisão 2",{exact:true})).toBeVisible({timeout:90000});
    expect(pageCounts.admin).toBeGreaterThanOrEqual(50);
    await page.getByRole("tab",{name:"Kids",exact:true}).click();
    const panel=page.getByRole("region",{name:"Administração Kids"});
    await panel.getByLabel("Situação").selectOption("pending");
    await panel.getByLabel("Buscar conteúdo").fill(last.title);
    await panel.locator(".adm-kids-row").filter({hasText:last.title}).getByRole("button",{name:"Aprovar no Kids"}).click();
    await expect(page.getByText("Catálogo compartilhado · Revisão 3",{exact:true})).toBeVisible({timeout:30000});
    expect(changes[0].format).toBe(2);
    expect(changes[0].items.upsert.map(x=>x.id)).toEqual([last.id]);
    expect(changes[0].items.remove).toEqual([]);
    expect(Buffer.byteLength(JSON.stringify(changes[0]))).toBeLessThan(4096);
    expect((await entries.findOne({scope,key:last.id})).item.kidsApproved).toBe(true);
    expect((await entries.findOne({scope,key:"shared-browser-0"}))._id.toString()).toBe(untouched._id.toString());
    expect(await entries.countDocuments({scope,group:"items"})).toBe(10000);
    await page.getByRole("tab",{name:"Prateleiras",exact:true}).click();
    await page.getByRole("checkbox",{name:"Música",exact:true}).uncheck();
    await page.getByRole("button",{name:"Salvar prateleiras"}).click();
    await expect(page.getByText("Catálogo compartilhado · Revisão 4",{exact:true})).toBeVisible({timeout:30000});
    expect(changes[1].items.upsert).toEqual([]);
    expect((await store.transaction(s=>store.read(s))).catalog.hiddenShelves).toContain("Música");
    viewer=await browser.newPage({baseURL:"http://127.0.0.1:4173"});
    await wire(viewer);
    await viewer.addInitScript(id=>{localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));localStorage.setItem("velyon-active-profile",id);localStorage.setItem("velyon-kids-youtube","on");sessionStorage.setItem("velyon-profile-chosen","1")},"12345678-1234-1234-1234-123456789abc");
    await viewer.goto("/");
    await expect(viewer.locator(".kids-home")).toContainText(last.title,{timeout:90000});
    expect(pageCounts.public).toBeGreaterThanOrEqual(50);
    console.log("Browser fixture: 10000 entries, "+pageCounts.admin+" admin pages, "+pageCounts.public+" public pages, two incremental writes.");
  }finally{
    if(viewer)await viewer.close();
    for(const k of ["VELYON_MONGODB_URI","VELYON_CATALOG_ADMIN_KEY","VELYON_DRIVE_PUBLIC"])
      if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];
    await db.dropDatabase();await client.close();
  }
});
