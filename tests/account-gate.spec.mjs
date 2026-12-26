import { expect, test } from "@playwright/test";

test.skip(process.env.VITE_PROFILE_SYNC !== "1", "Requer build da prévia com VITE_PROFILE_SYNC=1.");

test("bloqueia o catálogo até o login e restaura a sessão ao reabrir", async ({ page, browser }) => {
  let signedIn = false;
  const account = "a".repeat(64);
  let profile = null;
  const accountStatus = route => route.fulfill({json:{available:true, account:signedIn ? account : null, profile}});
  await page.route("**/api/account", accountStatus);
  await page.route("**/api/account?action=profile", route => {
    profile = route.request().postDataJSON().profile;
    return route.fulfill({json:profile});
  });
  await page.route("**/api/account?action=login", async route => {
    expect(route.request().method()).toBe("POST");
    const {email, password} = route.request().postDataJSON();
    expect(email).toBe("teste@example.com");
    signedIn = password === "senha-de-homologacao";
    return signedIn ? route.fulfill({status:204}) :
      route.fulfill({status:401, json:{error:"E-mail ou senha incorretos."}});
  });

  await page.goto("/");
  await expect(page.getByRole("heading", {name:"Entrar"})).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByLabel("E-mail").fill("teste@example.com");
  await page.getByLabel("Senha").fill("incorreta");
  await page.getByRole("button", {name:"Entrar", exact:true}).click();
  await expect(page.getByRole("alert")).toHaveText("E-mail ou senha incorretos.");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByLabel("Senha").fill("senha-de-homologacao");
  await page.getByRole("button", {name:"Entrar", exact:true}).click();
  await configureAndSelectProfile(page);
  expect(profile).toEqual({name:"Robert", avatar:"oceano"});

  const other = await browser.newContext();
  try {
    const device = await other.newPage();
    await device.route("**/api/account", accountStatus);
    await device.goto(page.url());
    await expect(device.getByRole("heading", {name:"Quem vai assistir?"})).toBeVisible();
    await expect(device.getByRole("button", {name:"Usar perfil Robert"})).toBeVisible();
    await expect(device.getByRole("heading", {name:"Configure seu perfil"})).toHaveCount(0);
  } finally {
    await other.close();
  }

  await page.reload();
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expect(page.getByRole("heading", {name:"Entrar"})).toHaveCount(0);

  await page.route("**/api/account?action=logout", route => {
    expect(route.request().method()).toBe("POST");
    signedIn = false;
    return route.fulfill({status:204});
  });
  await page.getByRole("button", {name:"Configurações", exact:true}).click();
  await page.getByRole("button", {name:"Conta e dados", exact:true}).click();
  await page.getByText("Conta Velyon", {exact:true}).click();
  await page.getByRole("button", {name:"Sair da conta"}).click();
  await expect(page.getByRole("heading", {name:"Entrar"})).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByLabel("E-mail").fill("teste@example.com");
  await page.getByLabel("Senha").fill("senha-de-homologacao");
  await page.getByRole("button", {name:"Entrar", exact:true}).click();
  await expect(page.getByRole("heading", {name:"Quem vai assistir?"})).toBeVisible();
  await expect(page.getByRole("button", {name:"Usar perfil Robert"})).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("mantém o catálogo fechado quando a API de conta está indisponível", async ({ page }) => {
  await page.route("**/api/account", route => route.fulfill({status:503}));
  await page.goto("/");
  await expect(page.getByRole("alert")).toHaveText("O login está indisponível no momento.");
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("encaminha uma conta recém-criada à configuração de perfil", async ({ page }) => {
  let signedIn = false;
  let registrations = 0;
  await page.route("**/api/account?action=profile", route => {
    return route.fulfill({json:route.request().postDataJSON().profile});
  });
  await page.route("**/api/account", route => route.fulfill({
    json: {available:true, account:signedIn ? "b".repeat(64) : null},
  }));
  await page.route("**/api/account?action=register", route => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({
      email:"nova@example.com", password:"senha-de-cadastro",
    });
    if (++registrations === 1) return route.fulfill({status:409, json:{error:"Este e-mail já foi usado."}});
    signedIn = true;
    return route.fulfill({status:204});
  });

  await page.goto("/");
  await page.getByRole("button", {name:"Criar conta", exact:true}).click();
  await expect(page.getByRole("heading", {name:"Criar conta"})).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByRole("button", {name:"Voltar para entrar"}).click();
  await expect(page.getByRole("heading", {name:"Entrar"})).toBeVisible();
  await page.getByRole("button", {name:"Criar conta", exact:true}).click();
  await page.getByLabel("E-mail").fill("nova@example.com");
  await page.getByLabel("Senha").fill("senha-de-cadastro");
  await page.getByRole("button", {name:"Criar conta", exact:true}).click();
  await expect(page.getByRole("alert")).toHaveText("Este e-mail já foi usado.");
  await page.getByRole("button", {name:"Criar conta", exact:true}).click();
  await configureAndSelectProfile(page);
});

async function configureAndSelectProfile(page) {
  await expect(page.getByRole("heading", {name:"Configure seu perfil"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByLabel("Nome do perfil").fill("Robert");
  await page.getByRole("button", {name:"Salvar perfil"}).click();
  await expect(page.getByRole("alert")).toHaveText("Escolha um avatar para continuar.");
  await page.getByRole("button", {name:"Ícones", exact:true}).click();
  await page.getByRole("button", {name:"Avatar oceano"}).click();
  await page.getByRole("button", {name:"Salvar perfil"}).click();
  await expect(page.getByRole("heading", {name:"Quem vai assistir?"})).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByRole("button", {name:"Usar perfil Robert"}).click();
  await expect(page.getByRole("navigation").first()).toBeVisible();
}

test("migra o perfil local da conta sem pedir nome e avatar novamente", async ({ page }) => {
  const account = "c".repeat(64);
  const profile = {name:"Perfil existente", avatar:"menta"};
  await page.addInitScript(({account, profile}) => {
    localStorage.setItem("velyon-account:" + account + ":velyon-main-profile", JSON.stringify(profile));
  }, {account, profile});
  await page.route("**/api/account", route => route.fulfill({json:{available:true, account, profile:null}}));
  await page.route("**/api/account?action=profile", route => {
    expect(route.request().postDataJSON()).toEqual({profile, onlyIfMissing:true});
    return route.fulfill({json:profile});
  });
  await page.goto("/");
  await expect(page.getByRole("button", {name:"Usar perfil Perfil existente"})).toBeVisible();
});

test("sincroniza perfil Kids, PIN, idade, avatar e preferências entre dois dispositivos",async({browser})=>{
  const account="d".repeat(64);
  const kidId="12345678-1234-1234-1234-123456789abc";
  const prefix="velyon-account:"+account+":";
  let state={revision:1,values:{}};
  const setup=async(ctx)=>{
    await ctx.route("**/api/account",r=>r.fulfill({json:{available:true,account,profile:{name:"Robert",avatar:"oceano"},state}}));
    await ctx.route("**/api/account?action=state",r=>{
      if(r.request().method()==="GET")return r.fulfill({json:state});
      const body=r.request().postDataJSON();
      if(body.revision!==state.revision)return r.fulfill({status:409,json:state});
      state={revision:state.revision+1,values:body.values};
      return r.fulfill({json:state});
    });
    await ctx.route("**/api/profile-sync",r=>r.fulfill({json:{revision:1,values:{"velyon-favorites":"[]","velyon-history":"[]"}}}));
  };
  const a=await browser.newContext(),b=await browser.newContext();
  try{
    await setup(a);await setup(b);
    await a.addInitScript(({prefix,kidId})=>{
      if(localStorage.getItem(prefix+"account-state-baseline-v1"))return;
      localStorage.setItem(prefix+"velyon-profiles",JSON.stringify([{id:kidId,name:"Aylla",kids:true,avatar:{characterId:"velyon-0-0-0"}}]));
      localStorage.setItem(prefix+"velyon-kids-pin","a".repeat(32)+":"+"b".repeat(64));
      localStorage.setItem(prefix+"kids-shorts-age:"+kidId,"2");
      localStorage.setItem(prefix+"velyon-kids-youtube","on");
      localStorage.setItem(prefix+"velyon-profile:"+kidId+":velyon-kids-shorts-saved",'["yt-abcdefghijk"]');
      localStorage.setItem(prefix+"velyon-auto-advance","off");
    },{prefix,kidId});
    const p=await a.newPage();await p.goto("/");
    await expect(p.getByRole("button",{name:"Usar perfil Aylla"})).toBeVisible();
    expect(state.values["kids-shorts-age:"+kidId]).toBe("2");
    const q=await b.newPage();await q.goto("/");
    await expect(q.getByRole("button",{name:"Usar perfil Aylla"})).toBeVisible();
    await q.getByRole("button",{name:"Usar perfil Robert"}).click();
    await q.getByRole("button",{name:"Configurações",exact:true}).click();
    await q.locator(".settings-nav").getByText("Velyon Kids").click();
    await expect(q.getByRole("button",{name:/7–8 anos/})).toHaveAttribute("aria-pressed","true");
    await q.getByRole("button",{name:/9–10 anos/}).click();
    await expect(q.getByText("Faixa etária salva.")).toBeVisible();
    expect(state.values["kids-shorts-age:"+kidId]).toBe("3");
    await p.reload();
    await expect(p.getByRole("button",{name:"Usar perfil Aylla"})).toBeVisible();
    expect(await p.evaluate(key=>localStorage.getItem(key),prefix+"kids-shorts-age:"+kidId)).toBe("3");
    expect(await q.evaluate(key=>localStorage.getItem(key),prefix+"velyon-profile:"+kidId+":velyon-kids-shorts-saved")).toBe('["yt-abcdefghijk"]');
    expect(await q.evaluate(key=>localStorage.getItem(key),prefix+"velyon-kids-pin")).toMatch(/^[a-f0-9]{32}:[a-f0-9]{64}$/);
  }finally{await a.close();await b.close()}
});

test("criação de Kids salva imediatamente o PIN e o perfil na conta",async({browser})=>{
  const account="e".repeat(64), contexts=await Promise.all([browser.newContext(),browser.newContext()]);
  let state={revision:1,values:{}};
  try{
    for(const context of contexts){
      await context.route("**/api/account",r=>r.fulfill({json:{available:true,account,profile:{name:"Robert",avatar:"oceano"},state}}));
      await context.route("**/api/account?action=state",r=>{
        if(r.request().method()==="GET")return r.fulfill({json:state});
        const body=r.request().postDataJSON();
        if(body.revision!==state.revision)return r.fulfill({status:409,json:state});
        state={revision:state.revision+1,values:body.values};
        return r.fulfill({json:state});
      });
      await context.route("https://static.tvmaze.com/**",r=>r.fulfill({contentType:"image/gif",body:Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7","base64")}));
      await context.route("**/api/profile-sync",r=>r.fulfill({json:{revision:1,values:{"velyon-favorites":"[]","velyon-history":"[]"}}}));
    }
    const p=await contexts[0].newPage();await p.goto("/");
    await p.getByRole("button",{name:"Usar perfil Robert"}).click();
    await p.getByRole("button",{name:"Configurações",exact:true}).click();
    await p.locator(".settings-nav").getByText("Velyon Kids").click();
    await p.getByLabel("PIN para sair do Kids").fill("2468");
    await p.getByRole("button",{name:"Criar perfil Kids"}).click();
    await expect(p.getByText("Perfil Kids criado.")).toBeVisible();
    expect(JSON.parse(state.values["velyon-profiles"])).toHaveLength(1);
    expect(state.values["velyon-kids-pin"]).toMatch(/^[a-f0-9]{32}:[a-f0-9]{64}$/);
    expect(state.values["velyon-kids-youtube"]).toBe("off");
    const q=await contexts[1].newPage();await q.goto("/");
    await q.getByRole("button",{name:"Gerenciar perfis"}).click();
    await q.getByRole("button",{name:"Editar perfil Kids"}).click();
    await q.getByRole("button",{name:"Desenhos",exact:true}).click();
    await q.getByLabel("Buscar por personagem ou obra").fill("Bob Esponja");
    await q.getByRole("button",{name:"Avatar de Bob Esponja",exact:true}).click();
    await q.getByRole("button",{name:"Salvar perfil"}).click();
    await expect(q.getByRole("button",{name:"Editar perfil Kids"})).toBeVisible();
    expect(JSON.parse(state.values["velyon-profiles"])[0].avatar).toEqual({characterId:"tvmaze-87436"});
    await q.getByRole("button",{name:"Concluir"}).click();
    await q.getByRole("button",{name:"Usar perfil Kids"}).click();
    await expect(q.getByRole("heading",{name:"Velyon Kids"})).toBeVisible();
    await q.getByRole("button",{name:"Trocar perfil Kids"}).click();
    await q.getByLabel("PIN do responsável").fill("2468");
    await q.getByRole("button",{name:"Confirmar saída"}).click();
    await expect(q.getByRole("button",{name:"Usar perfil Robert"})).toBeVisible();
  }finally{await Promise.all(contexts.map(c=>c.close()))}
});

test("exibe e-mail, confirma nova senha e permite sair pelo menu", async({page})=>{
  const account="f".repeat(64);
  let signedIn=true,changes=0;
  await page.route("**/api/account",r=>r.fulfill({json:{available:true,account:signedIn?account:null,email:signedIn?"robert@example.com":null,profile:{name:"Robert",avatar:"oceano"}}}));
  await page.route("**/api/account?action=password",r=>{
    expect(r.request().postDataJSON()).toEqual({currentPassword:"senha-atual-segura",newPassword:"senha-nova-segura"});
    changes++;
    return changes===1?r.fulfill({status:403,json:{error:"Senha atual incorreta."}}):r.fulfill({status:204});
  });
  await page.route("**/api/account?action=logout",r=>{signedIn=false;return r.fulfill({status:204})});
  await page.goto("/");
  await page.getByRole("button",{name:"Usar perfil Robert"}).click();
  await page.getByRole("button",{name:"Configurações",exact:true}).click();
  await page.getByRole("button",{name:"Conta e dados",exact:true}).click();
  await expect(page.getByText("robert@example.com",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Alterar senha"}).click();
  await page.getByLabel("Senha atual",{exact:true}).fill("senha-atual-segura");
  await page.getByLabel("Nova senha",{exact:true}).fill("senha-nova-segura");
  await page.getByLabel("Confirmar nova senha").fill("senha-outra-segura");
  await page.getByRole("button",{name:"Salvar nova senha"}).click();
  await expect(page.getByText("As novas senhas não coincidem.")).toBeVisible();
  expect(changes).toBe(0);
  await page.getByLabel("Confirmar nova senha").fill("senha-nova-segura");
  await page.getByRole("button",{name:"Salvar nova senha"}).click();
  await expect(page.getByText("Senha atual incorreta.")).toBeVisible();
  await page.getByRole("button",{name:"Salvar nova senha"}).click();
  await expect(page.getByText(/Senha alterada com sucesso/)).toBeVisible();
  await page.getByRole("button",{name:"Sair do usuário"}).click();
  await expect(page.getByRole("heading",{name:"Entrar"})).toBeVisible();
});
