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
