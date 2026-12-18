import {test,expect} from "@playwright/test";

test("Android activates account gate without the web preview flag and uses authenticated native transport",async({page})=>{
  const account="a".repeat(64);
  let signedIn=false, calls=[];
  await page.exposeFunction("mockVelyonApi",async options=>{
    calls.push(options);
    const {path,method,body}=options;
    let status=200,data={};
    if(path==="/api/account")data={available:true,account:signedIn?account:null,profile:signedIn?{name:"Robert",avatar:"oceano"}:null,state:{revision:1,values:{}}};
    else if(path==="/api/account?action=login"){
      expect(method).toBe("POST");
      expect(JSON.parse(Buffer.from(body,"base64").toString())).toEqual({email:"teste@example.com",password:"senha-teste"});
      signedIn=true;status=204;
    }else if(path==="/api/account?action=state")data={revision:1,values:{}};
    else if(path==="/api/account?action=logout"){signedIn=false;status=204;}
    else if(path==="/api/profile-sync")data={revision:1,values:{"velyon-favorites":"[]","velyon-history":"[]"}};
    return {status,headers:{"content-type":"application/json"},body:status===204?"":Buffer.from(JSON.stringify(data)).toString("base64")};
  });
  await page.addInitScript(()=>{
    window.androidBridge={};
    window.Capacitor={PluginHeaders:[{name:"VelyonApi",methods:[{name:"request",rtype:"promise"}]}],
      nativePromise:(plugin,method,options)=>window.mockVelyonApi(options)};
  });
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Entrar"})).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByLabel("E-mail").fill("teste@example.com");
  await page.getByLabel("Senha").fill("senha-teste");
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  await expect(page.getByRole("button",{name:"Usar perfil Robert"})).toBeVisible();
  await page.reload();
  await expect.poll(()=>calls.some(c=>c.path==="/api/account?action=state")).toBeTruthy();
  await expect(page.getByRole("button",{name:"Usar perfil Robert"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Entrar"})).toHaveCount(0);
});

test("Android without the new bridge cannot silently activate native account transport",async({page})=>{
  test.skip(process.env.VITE_PROFILE_SYNC==="1","Web flag intentionally forces the gate");
  await page.addInitScript(()=>{window.androidBridge={};window.Capacitor={PluginHeaders:[]};});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Entrar"})).toHaveCount(0);
});

test("Android receives Shorts, music and approved Kids videos from the account API",async({browser})=>{
  const account="c".repeat(64),kid="12345678-1234-1234-1234-123456789abc";
  const values={"velyon-profiles":JSON.stringify([{id:kid,name:"Kids",kids:true,avatar:"oceano"}]),
    "velyon-kids-youtube":"on","velyon-kids-pin":"a".repeat(32)+":"+"b".repeat(64)};
  const approved={id:"shared-kids-teste",title:"História infantil aprovada",kind:"Filme",genre:"Histórias",description:"Teste",
    license:"Teste",sourcePage:"https://example.com/video",youtubeId:"abcdefghijk",image:"https://example.com/broken-cover.jpg",kidsApproved:true};
  const calls=[];
  async function device(){
    const page=await browser.newPage({viewport:{width:1280,height:820}});
    await page.route("https://**",route=>route.abort());
    await page.exposeFunction("mockVelyonApi",async ({path})=>{
      calls.push(path);
      let data={};
      if(path==="/api/account")data={available:true,account,profile:{name:"Robert",avatar:"oceano"},state:{revision:1,values}};
      else if(path==="/api/account?action=state")data={revision:1,values};
      else if(path==="/api/profile-sync")data={revision:1,values:{"velyon-favorites":"[]","velyon-history":"[]"}};
      else if(path==="/api/catalog-shared")data={version:1,revision:1,items:[approved]};
      else if(path.startsWith("/api/community?shorts=1"))data={clips:[{id:"yt-abcdefghijk",youtubeId:"abcdefghijk",title:path.includes("kids=1")?"Short infantil aprovado":"Short adulto",author:"Canal teste",image:"",category:"Aprender",ages:[0]}],more:false,extra:[],savedIds:[]};
      else if(path.startsWith("/api/music?"))data={tracks:[{id:"12345678901",title:"Música de teste",artist:"Artista"}]};
      else if(path.startsWith("/api/music-library"))data={favorites:[],recent:[]};
      return {status:200,headers:{"content-type":"application/json"},body:Buffer.from(JSON.stringify(data)).toString("base64")};
    });
    await page.addInitScript(()=>{
      window.androidBridge={};
      window.Capacitor={PluginHeaders:[{name:"VelyonApi",methods:[{name:"request",rtype:"promise"}]},
        {name:"App",methods:[{name:"addListener",rtype:"callback"},{name:"removeListener",rtype:"promise"}]}],
        nativePromise:(plugin,method,options)=>plugin==="VelyonApi"?window.mockVelyonApi(options):Promise.resolve({}),
        nativeCallback:()=>Promise.resolve("1")};
    });
    await page.goto("/");
    return page;
  }
  const adult=await device();
  try{
    await adult.getByRole("button",{name:"Usar perfil Robert"}).click();
    await adult.locator("#app-sidebar").getByText("Shorts",{exact:true}).click();
    await expect(adult.locator(".vs-feed")).toContainText("Short adulto");
    await adult.locator("#app-sidebar").getByText("Música",{exact:true}).click();
    await expect(adult.getByText("Música de teste",{exact:true}).first()).toBeVisible();
  }finally{await adult.close()}
  const child=await device();
  try{
    await child.getByRole("button",{name:"Usar perfil Kids"}).click();
    await expect(child.locator(".kids-home")).toContainText(approved.title);
    await child.locator("#app-sidebar").getByText("Shorts",{exact:true}).click();
    await expect(child.locator(".vs-feed")).toContainText("Short infantil aprovado");
    expect(calls.some(path=>path.startsWith("/api/community?shorts=1&kids=1"))).toBe(true);
  }finally{await child.close()}
});
