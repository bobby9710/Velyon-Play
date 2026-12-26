import { expect, test } from "@playwright/test";

const film = { id: "shared-film", title: "Horizonte", genre: "Drama", kind: "Filme",
  license: "Teste", description: "Uma viagem", durationMinutes: 90, image: "https://example.test/art.jpg",
  sourcePage: "https://example.test/a.mp4", stream: "https://example.test/a.mp4" };
const episode = { ...film, kind: "Série", seriesId: "shared-series-show", seriesTitle: "Estação Azul",
  genre: "Dorama", season: 1, durationMinutes: 30 };
const items = [film, ...[1, 2].map(n => ({ ...episode, id: "shared-ep"+n, episode: n, title: "Capítulo "+n })),
  { ...film, id: "shared-clip", title: "Ritmo", genre: "Musical", durationMinutes: 4 }];
const menu = (page, name) => page.locator("#app-sidebar").getByRole("button", { name, exact: true });

async function openCatalog(page,name){
  const filters=page.getByRole("navigation",{name:"Categorias do catálogo"});
  if(!await filters.isVisible())await menu(page,"Catálogo").click();
  await filters.getByRole("button",{name,exact:true}).click();
}

test.beforeEach(async ({ page }) => {
  await page.route("https://**", route => route.abort());
  await page.route("**/api/catalog-shared", route => route.fulfill({ json: { version: 1, revision: 4, items } }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (process.env.VITE_PROFILE_SYNC !== "1") await page.goto("/");
});

test("coleções agrupam episódios e preservam a lista do perfil", async ({ page }) => {
  const hero = page.getByRole("region", { name: "Destaques", exact: true });
  await hero.getByRole("button", { name: "Adicionar à minha lista" }).click();
  await expect(page.getByRole("region", { name: "Minha lista" })).toBeVisible();
  await hero.getByRole("button", { name: "Remover da minha lista" }).click();
  await expect(page.getByRole("region", { name: "Minha lista" })).toHaveCount(0);
  await openCatalog(page,"Doramas");
  await expect(page.locator(".media-card").filter({ hasText: "Estação Azul" })).toHaveCount(1);
  await openCatalog(page,"Curtas");
  await expect(page.locator(".media-card").filter({ hasText: "Ritmo" })).toBeVisible();
  await menu(page, "Música").click();
  await expect(page.getByRole("button", { name: /Tocar mix aleatório/ })).toBeVisible();
});

test("admin pesquisa episódios e mantém edição ao filtrar", async ({ page }) => {
  await menu(page, "Admin").click();
  await expect(page.getByLabel("Buscar na biblioteca")).toHaveCount(0);
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button", { name: "Abrir painel" }).click();
  await page.getByRole("tab", {name:"Editor", exact:true}).click();
  await page.getByLabel("Buscar na biblioteca").fill("estacao azul");
  await expect(page.getByText("2 de 4 vídeos encontrados")).toBeVisible();
  await page.getByLabel("Título cadastrado").selectOption("shared-ep2");
  await page.getByRole("combobox", { name: "Filtrar por" }).selectOption("Filme");
  await expect(page.getByLabel("Título cadastrado")).toHaveValue("shared-ep2");
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Capítulo 2");
});

test("admin ordena destaques e restaura o carrossel automático sem excluir vídeos", async ({ page }) => {
  let data = { version: 1, revision: 4, items };
  await page.route("**/api/catalog-shared", route => {
    if (route.request().method() === "POST") {
      data = { ...route.request().postDataJSON(), revision: data.revision + 1 };
    }
    return route.fulfill({ json: data });
  });
  const open = async () => {
    await menu(page, "Admin").click();
    await page.getByLabel("Chave de administração").fill("fixture");
    await page.getByRole("button", { name: "Abrir painel" }).click();
  };
  await open();
  await page.getByRole("tab", {name:"Destaques", exact:true}).click();
  await page.getByRole("combobox", { name: "Fonte de vídeo" }).selectOption("YouTube");
  await expect(page.getByText("0 de 4 vídeos encontrados")).toBeVisible();
  await page.getByRole("combobox", { name: "Fonte de vídeo" }).selectOption("Link direto");
  const studio = page.locator(".curation");
  for (const title of ["Horizonte", "Ritmo"]) {
    await studio.locator("article").filter({ hasText: title }).getByText("Destacar").click();
  }
  await studio.getByLabel("Subir Ritmo").click();
  await studio.getByText("Salvar destaques").click();
  await expect(studio.getByText("Destaques salvos.")).toBeVisible();
  expect(data.featuredIds).toEqual(["shared-clip", "shared-film"]);
  await menu(page, "Início").click();
  await expect(page.getByRole("region", { name: "Destaques", exact: true }).locator("h1")).toHaveText("Ritmo");
  await open();
  await page.getByRole("tab", {name:"Destaques", exact:true}).click();
  await studio.getByText("Usar automático").click();
  await studio.getByText("Salvar destaques").click();
  await expect(studio.getByText("Destaques salvos.")).toBeVisible();
  expect(data.featuredIds).toEqual([]);
  expect(data.items).toHaveLength(4);
});

test("detalhes paginam episódios, trocam temporada e abrem obras relacionadas no celular", async ({page}) => {
  const entries = Array.from({length: 15}, (_, i) => ({
    ...episode, id: "shared-long-" + i, title: "Viagem " + (i+1),
    season: i === 14 ? 2 : 1, episode: i === 14 ? 1 : i+1
  }));
  entries.push({...episode, id:"shared-other", seriesId:"shared-series-other",
    seriesTitle:"Noites de verão", title:"O retorno", episode:1});
  await page.route("**/api/catalog-shared", route => route.fulfill({json:{version:1, revision:5, items:entries}}));
  await page.reload();
  await openCatalog(page,"Doramas");
  await page.locator(".media-card").filter({hasText:"Estação Azul"}).click();
  await page.setViewportSize({width:360,height:740});
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".episode-row")).toHaveCount(12);
  await dialog.getByLabel("Próxima página").click();
  await expect(dialog.locator(".episode-row")).toHaveCount(2);
  await dialog.getByText("E14 — Viagem 14").click();
  await expect(dialog.locator("h2")).toHaveText("Viagem 14");
  await expect(dialog.locator(".episode-row[aria-current=true]")).toContainText("Viagem 14");
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  await dialog.getByRole("combobox",{name:"Temporada"}).selectOption("2");
  await expect(dialog.locator(".episode-row")).toHaveCount(1);
  await dialog.locator(".episode-row").click();
  await expect(dialog.locator("h2")).toHaveText("Viagem 15");
  await dialog.getByRole("button",{name:"Noites de verão"}).click();
  await expect(dialog.locator("h2")).toHaveText("O retorno");
  await expect(dialog.locator(".season-select")).toHaveValue("1");
});

test("TV permite sair do seletor de temporada com as setas", async ({page}) => {
  await page.goto("/?tv=1");
  await openCatalog(page,"Doramas");
  await page.locator(".media-card").filter({hasText:"Estação Azul"}).click();
  const dialog = page.getByRole("dialog");
  const season = dialog.getByRole("combobox", {name:"Temporada"});
  await season.press("ArrowDown");
  await expect(dialog.locator(".episode-row").first()).toBeFocused();
  await season.press("ArrowUp");
  await expect(dialog.getByRole("button", {name:"Assistir", exact:true})).toBeFocused();
});

test("início separa sugestões por histórico e adições por data de cadastro", async ({page}) => {
  const year = await page.evaluate(() => new Date().getFullYear());
  const entries = [...items,
    {...film, id:"shared-new", title:"Estreia", year, addedAt:200},
    {...film, id:"shared-last", title:"Temporada anterior", year:year-1, addedAt:300},
    {...film, id:"shared-old", title:"Reencontro", year:year-5, addedAt:100},
    {...film, id:"shared-future", title:"Futuro", year:year+1, genre:"Música"},
  ];
  await page.route("**/api/catalog-shared", route => route.fulfill({json:{version:1,revision:5,items:entries}}));
  await page.evaluate(() => localStorage.setItem("velyon-history", JSON.stringify(["shared-film"])));
  await page.reload();
  const recent = page.getByRole("region",{name:"Adicionados recentemente"});
  await expect(recent.locator(".media-title").first()).toHaveText("Temporada anterior");
  await expect(recent.locator(".media-title").nth(1)).toHaveText("Estreia");
  await expect(recent.getByText("Estação Azul")).toHaveCount(1);
  const suggestions = page.getByRole("region",{name:"Recomendados para você",exact:true});
  await expect(suggestions).toContainText("Reencontro");
  await expect(suggestions).not.toContainText("Horizonte");
  await expect(suggestions).toContainText("Estreia");
  await page.evaluate(() => localStorage.removeItem("velyon-history"));
  await page.reload();
  await expect(recent).toBeVisible();
  await expect(suggestions).toHaveCount(0);
  await menu(page,"Admin").click();
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab", {name:"Editor", exact:true}).click();
  await page.getByLabel("Título cadastrado").selectOption("shared-new");
  await expect(page.getByLabel("Ano de lançamento")).toHaveValue(String(year));
});

test("admin confirma obra no TMDB e preserva os campos preenchidos", async ({page}) => {
  await page.route("**/api/catalog-tmdb?*", route => {
    const query = new URL(route.request().url()).searchParams;
    return route.fulfill({json: query.has("id")
      ? {year:"2024", description:"Sinopse externa", trailerId:"aqz-KE-bpKQ"}
      : {matches:[{id:12,title:"Horizonte",year:"2024"}]}});
  });
  await menu(page,"Admin").click();
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab", {name:"Editor", exact:true}).click();
  await page.getByLabel("Título cadastrado").selectOption("shared-film");
  await page.getByRole("button",{name:"Buscar metadados"}).click();
  await page.getByRole("button",{name:"Horizonte (2024)",exact:true}).click();
  await expect(page.getByLabel("Ano de lançamento")).toHaveValue("2024");
  await expect(page.getByLabel("Sinopse")).toHaveValue("Uma viagem");
  await expect(page.getByRole("button",{name:"Remover trailer"})).toBeVisible();
});

test("novo título recebe automaticamente capa e sinopse do TMDB", async ({page}) => {
  await page.route("**/api/catalog-tmdb?*", route => {
    const query = new URL(route.request().url()).searchParams;
    return route.fulfill({json: query.has("id")
      ? {year:"2024", description:"Sinopse automática", image:"https://example.test/tmdb.jpg"}
      : {matches:[{id:12,title:"Horizonte",year:"2024"}]}});
  });
  await menu(page,"Admin").click();
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab", {name:"Editor", exact:true}).click();
  await page.getByLabel("Título",{exact:true}).fill("Horizonte");
  await expect(page.getByLabel("Sinopse")).toHaveValue("Sinopse automática");
  await expect(page.getByLabel("Link da capa")).toHaveValue("https://example.test/tmdb.jpg");
});

test("admin agrupa falhas por fonte e salva a visibilidade das prateleiras", async ({page}) => {
  let catalog = {version:1, revision:4, items};
  await page.route("**/api/catalog-shared", route => {
    if (route.request().method() === "POST") catalog = {...route.request().postDataJSON(), revision:catalog.revision+1};
    return route.fulfill({json:catalog});
  });
  await page.evaluate(() => localStorage.setItem("velyon-playback-metrics", JSON.stringify([
    {kind:"início",source:"media.example.test",milliseconds:600},
    {kind:"falha",source:"media.example.test"},
    {kind:"início",source:"Drive local"},
  ])));
  await menu(page,"Admin").click();
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab", {name:"Fontes", exact:true}).click();
  await expect(page.getByRole("row",{name:/media.example.test/})).toContainText("600 ms");
  await expect(page.getByRole("row",{name:/Drive local/})).toContainText("Sem medições");
  await page.getByRole("tab", {name:"Prateleiras", exact:true}).click();
  await page.getByRole("checkbox",{name:"Filmes dublados PT-BR",exact:true}).uncheck();
  await page.getByRole("button",{name:"Subir Filmes dublados PT-BR"}).click();
  await page.getByRole("button",{name:"Salvar prateleiras"}).click();
  await expect(page.getByText("Prateleiras atualizadas.")).toBeVisible();
  await menu(page,"Início").click();
  await expect(page.getByRole("region",{name:"Filmes dublados PT-BR",exact:true})).toHaveCount(0);
  expect(catalog.shelfOrder.slice(0,2)).toEqual(["filmes","recentes"]);
  expect(catalog.hiddenShelves).toContain("Filmes em destaque");
  await expect(page.getByRole("region",{name:"Adicionados recentemente",exact:true})).toBeVisible();
});

test("perfil da conta envia favoritos ao segundo aparelho", async ({page, browser}) => {
  test.skip(process.env.VITE_PROFILE_SYNC !== "1", "Ative a integração simulada no build de teste.");
  test.setTimeout(90000);
  const account = {available:true, account:"a".repeat(64), profile:{name:"Robert",avatar:"oceano"}};
  let snapshot = {revision:1, values:{"velyon-favorites":"[]","velyon-history":"[]"}};
  async function mock(route) {
    const request = route.request();
    expect(request.headers().authorization).toBeUndefined();
    if (request.method() === "PUT") {
      const body = request.postDataJSON();
      if (body.revision !== snapshot.revision) return route.fulfill({status:409,json:snapshot});
      snapshot = {revision:snapshot.revision+1,values:body.values};
    } else expect(request.method()).toBe("GET");
    return route.fulfill({json:snapshot});
  }
  const other = await browser.newContext({baseURL:"http://127.0.0.1:4173"});
  try {
    await other.route("https://**",route=>route.abort());
    const receiver = await other.newPage();
    for (const device of [page,receiver]) {
      await device.route("**/api/account",r=>r.fulfill({json:account}));
      await device.route("**/api/profile-sync",mock);
      await device.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:4,items}}));
      await device.emulateMedia({reducedMotion:"reduce"});
      await device.goto("/");
      await device.getByRole("button",{name:"Usar perfil Robert"}).click();
    }
    await expect(receiver.getByRole("region",{name:"Minha lista",exact:true})).toHaveCount(0);
    await page.bringToFront();
    const hero = page.getByRole("region",{name:"Destaques",exact:true});
    await hero.getByRole("button",{name:"Adicionar à minha lista"}).click();
    await expect.poll(()=>JSON.parse(snapshot.values["velyon-favorites"]).length,{timeout:35000}).toBeGreaterThan(0);
    await receiver.bringToFront();
    await expect(receiver.getByRole("region",{name:"Minha lista",exact:true})).toBeVisible({timeout:35000});
  } finally { await other.close(); }
});

test("admin exibe métricas centralizadas por plataforma", async ({page}) => {
  test.skip(process.env.VITE_SOURCE_MONITOR !== "1", "Ative o monitor no build de teste.");
  await page.route("**/api/source-monitor", route => {
    expect(route.request().headers().authorization).toBe("Bearer fixture");
    return route.fulfill({json:{rows:[{source:"media.example.com",platform:"TV",starts:4,failures:2,stalls:1,timingCount:2,timingTotal:1500}]}});
  });
  await menu(page,"Admin").click();
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab", {name:"Fontes", exact:true}).click();
  const row = page.getByRole("row",{name:/media.example.com/});
  await expect(row).toContainText("TV");
  await expect(row).toContainText("750 ms");
});

test("conta restaura favoritos no Principal sem alterar os do convidado", async ({page}) => {
  test.skip(process.env.VITE_PROFILE_SYNC !== "1", "Ative a integração simulada no build de teste.");
  await page.route("**/api/account",r => r.fulfill({json:{available:true,account:"a".repeat(64),profile:{name:"Robert",avatar:"oceano"}}}));
  await page.route("**/api/profile-sync",r => {
    expect(r.request().headers().authorization).toBeUndefined();
    return r.fulfill({json:{revision:1,values:{"velyon-favorites":JSON.stringify(["shared-film"]),"velyon-history":"[]"}}});
  });
  await page.addInitScript(() => localStorage.setItem("velyon-favorites",'["convidado"]'));
  await page.goto("/?conta=ok");
  await page.getByRole("button",{name:"Usar perfil Robert"}).click();
  await expect(page.getByRole("region",{name:"Minha lista",exact:true})).toContainText("Horizonte");
  expect(await page.evaluate(() => localStorage.getItem("velyon-favorites"))).toBe('["convidado"]');
});

test("home limita pôsteres, carrega sob demanda e permite navegar nas duas direções", async ({page}) => {
  const titles = Array.from({length:25}, (_, i) => ({...film, id:"shared-film-"+i, title:"Obra "+i,
    addedAt:1000+i, audioLanguages:["pt-BR"]}));
  await page.route("**/api/catalog-shared", route => route.fulfill({json:{version:1,revision:1,
    shelfOrder:["filmes","recentes","animes"],items:titles}}));
  await page.reload();
  const row = page.getByRole("region",{name:"Filmes dublados PT-BR"});
  await expect(row.locator(".home-poster")).toHaveCount(20);
  await expect(page.locator(".pending-posters, .pending-live").first()).toBeAttached();
  const rail = row.locator(".poster-track");
  await rail.hover();
  await row.getByRole("button",{name:/Avançar em/}).click();
  await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  await row.getByRole("button",{name:/Voltar em/}).click();
  await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBe(0);
  await page.locator(".pending-live").first().scrollIntoViewIfNeeded();
  await expect(page.getByRole("region",{name:"Ao vivo no RS"})).toBeVisible();
});

test("home exibe pôsteres disponíveis enquanto atualiza e mantém proporção 2:3 no celular", async ({page})=>{
  await page.setViewportSize({width:360,height:740});
  let release;
  const gate = new Promise(resolve=>{release=resolve});
  await page.route("**/api/catalog-shared", async route=>{
    await gate;
    await route.fulfill({json:{version:1,revision:1,items}});
  });
  await page.reload({waitUntil:"domcontentloaded"});
  await expect(page.locator(".home-poster").first()).toBeVisible();
  await expect(page.locator(".poster-loading")).toHaveCount(0);
  await expect(page.locator(".catalog-sync-status")).toBeVisible();
  release();
  await expect(page.locator(".poster-loading")).toHaveCount(0);
  const poster = page.locator(".home-poster").first();
  await expect(poster).toBeVisible();
  const box = await poster.boundingBox();
  expect(box.width/box.height).toBeCloseTo(2/3,2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await poster.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("admin abre a série agrupada na biblioteca e edita o episódio escolhido", async ({page}) => {
  await menu(page,"Admin").click();
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  const library = page.getByRole("region",{name:"Biblioteca", exact:true});
  await library.getByRole("searchbox").fill("estacao azul");
  await library.getByRole("button",{name:/Estação Azul/i}).click();
  await library.getByRole("row").filter({hasText:"Capítulo 2"}).getByText("Editar").click();
  await expect(page.getByLabel("Título cadastrado")).toHaveValue("shared-ep2");
  await page.getByRole("tab",{name:"Biblioteca"}).click();
  await expect(library.getByRole("searchbox")).toHaveValue("estacao azul");
});
