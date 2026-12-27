import {test,expect} from "@playwright/test";
import {MongoClient} from "mongodb";
import handler from "../api/music-library.ts";
import {cookieName,signSession} from "../scripts/account-session.ts";

test("sincroniza biblioteca entre aparelhos da mesma conta",async({browser})=>{
  test.skip(process.env.VITE_PROFILE_SYNC!=="1");
  const docs=new Map();
  const original=MongoClient.prototype.db;
  const account="a".repeat(64);
  const secret="x".repeat(48);
  Object.assign(process.env,{VELYON_ACCOUNT_SESSION_SECRET:secret,VELYON_MONGODB_URI:"mongodb://localhost",VERCEL_ENV:"production",VERCEL_PROJECT_PRODUCTION_URL:"test.local"});
  MongoClient.prototype.db=()=>({collection:()=>({
    findOne:async({_id})=>structuredClone(docs.get(_id)),
    updateOne:async({_id,revision},{$set})=>{
      docs.set(_id,{...$set,revision:revision+1});return {matchedCount:1};
    }
  })});
  async function open(){
    const p=await browser.newPage();
    await p.route(/^https:/,r=>r.abort());
    await p.route("**/api/account",r=>r.fulfill({json:{available:true,account,profile:{name:"Robert",avatar:"oceano"}}}));
    await p.route("**/api/profile-sync",r=>r.fulfill({json:{revision:1,values:{}}}));
    await p.route("**/api/music?*",r=>r.fulfill({json:{tracks:[{id:"abcdefghijk",title:"Teste",artist:"Banda"}]}}));
    await p.route("**/api/music-library?*",async r=>{
      const req=r.request();
      const headers={host:"test.local",origin:"https://test.local",cookie:cookieName+"="+signSession(account,Date.now()+60000,secret)};
      let status=200;
      await handler({headers,query:Object.fromEntries(new URL(req.url()).searchParams),method:req.method(),body:req.postDataJSON()},
        {setHeader(){},status(n){status=n;return this},end(){return r.fulfill({status})},json(json){return r.fulfill({status,json})}});
    });
    await p.goto("/");
    await p.getByRole("button",{name:"Usar perfil Robert"}).click();
    await p.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
    return p;
  }
  try{
    const first=await open();
    await first.locator(".vm-hero").getByText("Salvar",{exact:true}).click();
    await expect.poll(()=>docs.get(account+":default")?.favorites.length).toBe(1);
    const second=await open();
    await second.locator(".vm-library").getByLabel("Remover da biblioteca").click();
    await expect.poll(()=>docs.get(account+":default")?.favorites.length).toBe(0);
    await first.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await expect(first.getByText("Sua biblioteca está vazia")).toBeVisible();
    await first.close();await second.close();
  } finally {MongoClient.prototype.db=original}
});
