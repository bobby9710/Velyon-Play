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
