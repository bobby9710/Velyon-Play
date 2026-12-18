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
  const approved={id:"shared-kids-teste",title:"Música infantil aprovada",kind:"Filme",genre:"Musical",description:"Teste",
    license:"Teste",sourcePage:"https://example.com/video",youtubeId:"abcdefghijk",image:"https://example.com/broken-cover.jpg",kidsApproved:true};
  const calls=[];
  async function device(){
    const page=await browser.newPage({viewport:{width:1280,height:820}});
    await page.route("https://**",route=>route.abort());
    // A stable embedded document avoids Chromium's network-error interstitial
    // generating late pointer/focus events during orientation changes.
    await page.route("https://www.youtube-nocookie.com/embed/**",route=>route.fulfill({
      contentType:"text/html",body:"<!doctype html><html><body><main data-testid='youtube-fixture'>Player de teste</main></body></html>"
    }));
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
      window.androidBridge={};window.videoDisplayCalls=[];
      window.Capacitor={PluginHeaders:[{name:"VelyonApi",methods:[{name:"request",rtype:"promise"}]},
        {name:"VelyonPlayer",methods:[{name:"setVideoDisplayMode",rtype:"promise"},{name:"setExperienceMode",rtype:"promise"}]},
        {name:"App",methods:[{name:"addListener",rtype:"callback"},{name:"removeListener",rtype:"promise"}]}],
        nativePromise:(plugin,method,options)=>plugin==="VelyonApi"?window.mockVelyonApi(options):(window.videoDisplayCalls.push({method,options}),Promise.resolve({})),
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
    await adult.getByRole("button",{name:"Tocar Música de teste",exact:true}).first().click();
    await expect(adult.locator(".embedded-player iframe")).toBeVisible();
    expect(await adult.evaluate(()=>window.videoDisplayCalls.filter(c=>c.method==="setVideoDisplayMode"))).toEqual([]);
    await expect.poll(()=>adult.evaluate(()=>window.videoDisplayCalls.some(c=>c.method==="setExperienceMode"&&c.options.mode==="music"))).toBe(true);
    await adult.setViewportSize({width:390,height:820});
    const player=adult.locator(".embedded-music");
    const toolbar=player.locator(".music-player-controls");
    const source=await player.locator("iframe").getAttribute("src");
    await player.frameLocator("iframe").getByTestId("youtube-fixture").waitFor();
    await adult.mouse.move(-10,-10);
    await adult.evaluate(()=>window.dispatchEvent(new Event("velyon-music-touch")));
    await expect(toolbar).toBeVisible();
    await expect(toolbar.getByRole("button",{name:"Minimizar música"})).toBeVisible();
    await expect(toolbar.getByRole("button",{name:"Tela cheia",exact:true})).toHaveCount(0);
    await expect(toolbar.getByRole("button",{name:"Recarregar vídeo"})).toHaveCount(0);
    expect(await toolbar.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>innerHeight/2})).toBe(true);
    await expect(toolbar).toBeHidden({timeout:5000});
    await adult.evaluate(()=>window.dispatchEvent(new Event("velyon-music-touch")));
    await expect(toolbar).toBeVisible();
    // Wide phone in landscape: the embed fills the viewport, not an oversized crop.
    await adult.setViewportSize({width:884,height:398});
    await adult.mouse.move(-10,-10);
    await adult.evaluate(()=>{
      document.documentElement.style.setProperty("--velyon-music-cutout-left","34px");
      document.documentElement.style.setProperty("--velyon-music-cutout-bottom","4px");
      window.dispatchEvent(new Event("velyon-music-touch"));
    });
    await expect(player.locator("iframe")).toHaveAttribute("src",source);
    await expect.poll(()=>player.locator("iframe").evaluate(el=>{
      const r=el.getBoundingClientRect();
      return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];
    })).toEqual([0,0,884,398]);
    await expect.poll(()=>toolbar.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return [Math.round(innerHeight-r.bottom),Math.round((r.left+r.right)/2)];
    })).toEqual([40,459]);
    await expect(toolbar).toBeVisible();
    await expect(toolbar).toBeHidden({timeout:5000});
    await adult.evaluate(()=>window.dispatchEvent(new Event("velyon-music-touch")));
    await toolbar.getByRole("button",{name:"Voltar",exact:true}).click();
    await expect.poll(()=>adult.evaluate(()=>window.videoDisplayCalls.some(c=>c.method==="setExperienceMode"&&c.options.mode==="none"))).toBe(true);
  }finally{await adult.close()}
  const child=await device();
  try{
    await child.getByRole("button",{name:"Usar perfil Kids"}).click();
    await expect(child.locator(".kids-home")).toContainText(approved.title);
    await child.locator("#app-sidebar").getByText("Shorts",{exact:true}).click();
    await expect(child.locator(".vs-feed")).toContainText("Short infantil aprovado");
    expect(calls.some(path=>path.startsWith("/api/community?shorts=1&kids=1"))).toBe(true);
    await child.locator("#app-sidebar").getByText("Musicais",{exact:true}).click();
    await child.getByRole("button",{name:"Embaralhar e reproduzir"}).click();
    await expect(child.locator(".embedded-player iframe")).toBeVisible();
    expect(await child.evaluate(()=>window.videoDisplayCalls.filter(c=>c.method==="setVideoDisplayMode"))).toEqual([]);
    const childToolbar=child.locator(".embedded-music .music-player-controls");
    await expect(childToolbar).toBeVisible();
    await expect(childToolbar.getByRole("button",{name:"Tela cheia",exact:true})).toHaveCount(0);
    await expect(childToolbar.getByRole("button",{name:"Recarregar vídeo"})).toHaveCount(0);
    await expect.poll(()=>child.evaluate(()=>window.videoDisplayCalls.some(c=>c.method==="setExperienceMode"&&c.options.mode==="music"))).toBe(true);
    await child.setViewportSize({width:884,height:398});
    await child.locator(".embedded-music").frameLocator("iframe").getByTestId("youtube-fixture").waitFor();
    await child.mouse.move(-10,-10);
    await child.evaluate(()=>window.dispatchEvent(new Event("velyon-music-touch")));
    await expect.poll(()=>child.locator(".embedded-music iframe").evaluate(el=>{
      const r=el.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)];
    })).toEqual([884,398]);
    await expect.poll(()=>childToolbar.evaluate(el=>Math.round(innerHeight-el.getBoundingClientRect().bottom))).toBe(36);
    await expect(childToolbar).toBeHidden({timeout:5000});
    await child.evaluate(()=>window.dispatchEvent(new Event("velyon-music-touch")));
    await expect(childToolbar).toBeVisible();
  }finally{await child.close()}
});

test("Android renders the two reported Drive thumbnails through native binary transport",async({page})=>{
  const account="d".repeat(64);
  const png="iVBORw0KGgoAAAANSUhEUgAAABQAAAAMCAIAAADtbgqsAAAAGUlEQVR4nGNUyqxgIBcwka1zVPOoZpprBgAHkQEbWkh2TQAAAABJRU5ErkJggg==";
  const titles=[
    {id:"drive-curta-fixture",title:"CURTAS - Dia Mundial da Gentileza 2027(1080p)",kind:"Filme",genre:"Google Drive"},
    {id:"drive-anime-fixture",title:"Tensei Akujo no Kuro Rekishi Temporada 1",kind:"Anime",genre:"Google Drive"}
  ].map(item=>({...item,driveId:item.id,description:"Vídeo de teste",cloudDrive:true,image:"/api/acervo?thumbnail=1&id="+item.id}));
  const calls=[];
  // Direct WebView requests fail; native requests return the exact image bytes.
  await page.route("https://**",route=>route.abort());
  await page.exposeFunction("mockVelyonApi",async ({path})=>{
    calls.push(path);
    if(path.startsWith("/api/acervo?thumbnail=1"))return {status:200,headers:{"content-type":"image/png"},body:png};
    let data={};
    if(path==="/api/account")data={available:true,account,profile:{name:"Robert",avatar:"oceano"},state:{revision:1,values:{}}};
    else if(path==="/api/account?action=state")data={revision:1,values:{}};
    else if(path==="/api/profile-sync")data={revision:1,values:{"velyon-favorites":"[]","velyon-history":"[]"}};
    else if(path==="/api/acervo?status=1")data={configured:true,publicAccess:true};
    else if(path==="/api/acervo")data={items:titles};
    else if(path==="/api/catalog-shared")data={version:1,revision:1,items:[]};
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
  await page.getByRole("button",{name:"Usar perfil Robert"}).click();
  await page.locator("#app-sidebar").getByText("Pesquisar",{exact:true}).click();
  for(const item of titles){
    await page.getByLabel("Pesquisar no catálogo").fill(item.title);
    const card=page.locator(".media-card").filter({hasText:item.title}).first();
    await expect(card).toBeVisible();
    await expect(card.locator("img")).toHaveAttribute("src",/^blob:/);
    await expect.poll(()=>card.locator("img").evaluate(image=>image.naturalWidth)).toBe(20);
    expect(calls.some(path=>path.includes("thumbnail=1&id="+item.id))).toBe(true);
  }
});
