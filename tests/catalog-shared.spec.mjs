import { expect, test } from "@playwright/test";

test("publishes a short episode and shows it in a separate viewer session", async ({ browser, page }) => {
  let catalog = { version: 1, revision: 0, items: [] };
  const key = "fixture-admin-key-with-32-characters";
  async function mockCatalog(target) {
    await target.route("**/api/catalog-shared", async route => {
      const request = route.request();
      if (request.method() === "POST") {
        expect(request.headers().authorization).toBe("Bearer " + key);
        const submitted = request.postDataJSON();
        catalog = { ...submitted, revision: submitted.revision + 1 };
      }
      await route.fulfill({ json: catalog });
    });
  }
  await mockCatalog(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Admin", exact: true }).first().click();
  await page.getByLabel("Chave de administração").fill(key);
  await page.getByRole("button", { name: "Abrir painel" }).click();
  await page.getByRole("tab", {name:"Editor", exact:true}).click();
  await page.getByRole("combobox", { name: "Tipo", exact: true }).selectOption("Série");
  await page.getByLabel("Nome da série ou anime").fill("Série compartilhada de teste");
  await page.getByLabel("Título", { exact: true }).fill("Primeiro episódio");
  await page.getByLabel("Link do vídeo").fill("https://youtu.be/aqz-KE-bpKQ");
  await page.getByLabel("Licença ou autorização").fill("Teste");
  await page.getByLabel("Duração em minutos").fill("7");
  await page.getByLabel("Aprovar este vídeo para o Kids").check();
  await page.getByRole("button", { name: "Salvar e cadastrar próximo episódio" }).click();
  await expect(page.getByText("Salvo e publicado no Velyon.")).toBeVisible();
  await expect(page.getByLabel("Número do episódio")).toHaveValue("2");
  expect(catalog.items[0].kidsApproved).toBe(true);
  await expect(page.getByLabel("Aprovar este vídeo para o Kids")).not.toBeChecked();
  expect(catalog.items[0].image).toBe("https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg");

  const viewer = await browser.newPage();
  try {
    await mockCatalog(viewer);
    await viewer.goto("/");
    await viewer.getByRole("button", { name: "Catálogo", exact: true }).click();
    await viewer.getByRole("navigation",{name:"Categorias do catálogo"}).getByRole("button",{name:"Séries",exact:true}).click();
    await expect(viewer.locator(".media-card").filter({ hasText: "Série compartilhada de teste" })).toBeVisible();
  } finally { await viewer.close(); }
});

test("reviews and publishes several links as one series", async ({ page }) => {
  let catalog = { version: 1, revision: 0, items: [] };
  const videos = ["https://youtu.be/aaaaaaaaaaa", "https://youtu.be/bbbbbbbbbbb"];
  await page.route("**/api/catalog-shared", async route => {
    if (route.request().method() === "POST") {
      const submitted = route.request().postDataJSON();
      catalog = { ...submitted, revision: submitted.revision + 1 };
    }
    await route.fulfill({ json: catalog });
  });
  await page.route("**/api/catalog-import", async route => {
    expect(route.request().postDataJSON().links).toEqual(videos);
    await route.fulfill({ json: {
      messages: [], drafts: videos.map((url, i) => ({
        url, title: "Episódio " + (i + 1), original: "Dorama T1E" + (i + 1), kind: "Série", seriesTitle: "Dorama de Teste",
        season: 1, episode: i + 1, genre: "Dorama", description: "", image: "https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg",
      })),
    } });
  });
  let searches = 0;
  await page.route("**/api/catalog-tmdb?*", route => {
    const query = new URL(route.request().url()).searchParams;
    if (!query.has("id")) {
      searches++;
      expect(query.get("title")).toBe("Dorama de Teste");
      return route.fulfill({json:{matches:[{id:10,title:"Dorama de Teste",year:"2024"}]}});
    }
    return route.fulfill({json:{year:"2024", image:"https://example.test/tmdb.jpg", trailerId:"aqz-KE-bpKQ"}});
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Admin", exact: true }).first().click();
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button", { name: "Abrir painel" }).click();
  await page.getByRole("tab", {name:"Importar", exact:true}).click();
  await page.getByLabel("Links dos vídeos").fill(videos.join("\n"));
  await page.getByRole("button", { name: "Analisar links" }).click();
  await expect(page.getByText("Itens selecionados · 2 de 2 | Obras agrupadas · 1")).toBeVisible();
  await page.getByLabel("Licença ou autorização do lote").fill("Teste");
  await page.getByLabel("Aprovar para o Kids os vídeos publicados neste lote").check();
  await page.getByRole("button", { name: "Publicar selecionados" }).click();
  await expect(page.getByText("2 itens publicados.")).toBeVisible();
  expect(searches).toBe(1);
  expect(catalog.items.every(item => item.year === 2024 && item.image === "https://example.test/tmdb.jpg" &&
    item.trailerId === "aqz-KE-bpKQ")).toBe(true);
  expect(catalog.items.map(item => item.episode)).toEqual([1, 2]);
  expect(catalog.items.every(item => item.kidsApproved)).toBe(true);
  expect(catalog.items[0].seriesId).toBe(catalog.items[1].seriesId);
});

test("continues importing a playlist after publishing a page", async ({ page }) => {
  let catalog = { version: 1, revision: 0, items: [] };
  const link = "https://youtube.com/playlist?list=PLiVZwN5r4GLFAO_W_e2CEQ9Y54TVIyLTk";
  await page.route("**/api/catalog-shared", async route => {
    if (route.request().method() === "POST") {
      const submitted = route.request().postDataJSON();
      catalog = { ...submitted, revision: submitted.revision + 1 };
    }
    await route.fulfill({ json: catalog });
  });
  await page.route("**/api/catalog-import", async route => {
    const { links, playlistPage } = route.request().postDataJSON();
    expect(links).toEqual([link]);
    const episode = playlistPage ? 2 : 1;
    if (playlistPage) expect(playlistPage).toBe("CAoQAA");
    await route.fulfill({ json: {
      nextPlaylistPage: playlistPage ? undefined : "CAoQAA", messages: [], drafts: [{
        url: episode === 1 ? "https://youtu.be/aaaaaaaaaaa" : "https://youtu.be/bbbbbbbbbbb",
        title: "Episódio " + episode, original: "Original " + episode, kind: "Série",
        seriesTitle: "Série de playlist", season: 1, episode, genre: "Drama",
        description: "Ana escapa da cidade.\nInscreva-se no canal https://example.test",
        image: "https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg",
      }],
    } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Admin", exact: true }).first().click();
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button", { name: "Abrir painel" }).click();
  await page.getByRole("tab", {name:"Importar", exact:true}).click();
  await page.getByLabel("Links dos vídeos").fill(link);
  await page.getByRole("button", { name: "Analisar links", exact: true }).click();
  await page.getByLabel("Licença ou autorização do lote").fill("Teste");
  await page.getByRole("button", { name: "Publicar selecionados" }).click();
  await expect(page.getByText("1 item publicado.")).toBeVisible();
  await page.getByRole("button", { name: "Analisar próxima página da playlist" }).click();
  await expect(page.getByText("Original · Original 2")).toBeVisible();
  await page.getByRole("button", { name: "Publicar selecionados" }).click();
  await expect(page.getByText("1 item publicado.")).toBeVisible();
  expect(catalog.items.map(item => item.episode)).toEqual([1, 2]);
  expect(catalog.items[0].seriesId).toBe(catalog.items[1].seriesId);
  await page.getByRole("tab", {name:"Editor", exact:true}).click();
  await page.getByRole("combobox", { name: "Título cadastrado" }).selectOption(catalog.items[0].id);
  await page.getByRole("button", { name: "Limpar divulgação da sinopse" }).click();
  await expect(page.getByRole("textbox", { name: "Sinopse", exact: true })).toHaveValue("Ana escapa da cidade.");
  await page.getByRole("button", { name: "Salvar e publicar", exact: true }).click();
  await expect(page.getByText("Salvo e publicado no Velyon.")).toBeVisible();
  expect(catalog.items[0].description).toBe("Ana escapa da cidade.");
});

test("moves a published movie into its series without changing its ID", async ({ page }) => {
  const url = "https://www.youtube.com/watch?v=aaaaaaaaaaa";
  const movie = {
    id: "shared-resgate-film", title: "Cirurgia Ilegal", kind: "Filme", genre: "Ação", description: "Sinopse revisada",
    sourcePage: url, youtubeId: "aaaaaaaaaaa", image: "https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg", license: "Autorizado",
  };
  let catalog = { version: 1, revision: 1, items: [movie, {
    ...movie, id: "shared-resgate-first", kind: "Série", youtubeId: "bbbbbbbbbbb",
    seriesTitle: "Resgate", seriesId: "shared-series-resgate", season: 1, episode: 1,
  }] };
  await page.route("**/api/catalog-shared", async route => {
    if (route.request().method() === "POST") {
      const submitted = route.request().postDataJSON();
      catalog = { ...submitted, revision: submitted.revision + 1 };
    }
    await route.fulfill({ json: catalog });
  });
  await page.route("**/api/catalog-import", route => route.fulfill({ json: { messages: [], drafts: [{
    url, original: "Cirurgia Ilegal ⚡ RESGATE ⚡ Filmes Completos Dublados", title: "Cirurgia Ilegal",
    kind: "Série", seriesTitle: "RESGATE", season: 1, episode: 10,
    genre: "Ação", description: "", image: movie.image,
  }] } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Admin", exact: true }).first().click();
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button", { name: "Abrir painel" }).click();
  await page.getByRole("tab", {name:"Importar", exact:true}).click();
  await page.getByLabel("Links dos vídeos").fill("https://www.youtube.com/playlist?list=PLiVZwN5r4GLFAO_W_e2CEQ9Y54TVIyLTk");
  await page.getByRole("button", { name: "Analisar links", exact: true }).click();
  await expect(page.getByText("Publicado como filme. Ao salvar, será movido para a série.")).toBeVisible();
  await page.getByRole("button", { name: "Publicar selecionados" }).click();
  await expect(page.getByText("1 item reclassificado.")).toBeVisible();
  expect(catalog.items).toHaveLength(2);
  expect(catalog.items[0]).toMatchObject({
    id: movie.id, kind: "Série", seriesId: "shared-series-resgate", episode: 10,
    description: movie.description, license: movie.license,
  });
  await page.getByRole("tab", {name:"Editor", exact:true}).click();
  await page.getByRole("combobox",{name:"Título cadastrado"}).selectOption(movie.id);
  await page.getByLabel("Título",{exact:true}).fill("Resgate");
  await page.getByLabel("Aplicar este título a todos os 2 episódios").check();
  await page.getByText("Salvar e publicar",{exact:true}).click();
  await expect(page.getByText("Título aplicado aos 2 episódios.")).toBeVisible();
  expect(catalog.items.map(item => [item.title,item.episode,item.youtubeId]))
    .toEqual([["Resgate",10,"aaaaaaaaaaa"],["Resgate",1,"bbbbbbbbbbb"]]);
});

test("imports all 195 videos from a playlist as one animated series", async ({ page }) => {
  const link = "https://www.youtube.com/playlist?list=PL33eU3XPZuhIXWYhK-lKIr1iwfNwm9ah2";
  let catalog = { version: 1, revision: 0, items: [] };
  let requests = 0;
  await page.route("**/api/catalog-shared", async route => {
    if (route.request().method() === "POST") {
      const submitted = route.request().postDataJSON();
      catalog = { ...submitted, revision: submitted.revision + 1 };
    }
    await route.fulfill({ json: catalog });
  });
  await page.route("**/api/catalog-import", async route => {
    const { links, playlistPage } = route.request().postDataJSON();
    expect(links).toEqual([link]);
    const start = Number(playlistPage ?? 0);
    expect(start).toBe(requests++ * 20);
    const count = Math.min(20, 195 - start);
    const drafts = Array.from({ length: count }, (_, offset) => {
      const position = start + offset;
      const videoId = "picapau" + String(position).padStart(4, "0");
      return { url: "https://youtu.be/" + videoId, original: "Vídeo " + position, title: "Hora do desenho " + position,
        kind: "Filme", seriesTitle: "", season: 1, episode: 0, playlistPosition: position,
        genre: "", description: "", image: "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg" };
    });
    await route.fulfill({ json: { messages: [], drafts, nextPlaylistPage: start + count < 195 ? String(start + count) : undefined } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Admin", exact: true }).first().click();
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button", { name: "Abrir painel" }).click();
  await page.getByRole("tab", {name:"Importar", exact:true}).click();
  await page.getByLabel("Links dos vídeos").fill(link);
  await page.getByRole("button", { name: "Analisar playlist inteira" }).click();
  await expect(page.getByText("Itens selecionados · 195 de 195 | Obras agrupadas · 0")).toBeVisible();
  await page.getByLabel("Nome do desenho animado").fill("Pica-Pau");
  await page.getByRole("button", { name: "Classificar selecionados como desenho animado" }).click();
  await expect(page.getByText("Itens selecionados · 195 de 195 | Obras agrupadas · 1")).toBeVisible();
  await page.getByRole("button", { name: "Próxima página da revisão" }).click();
  await expect(page.getByLabel("Episódio", { exact: true }).first()).toHaveValue("21");
  await page.getByLabel("Licença ou autorização do lote").fill("Teste");
  await page.getByRole("button", { name: "Publicar selecionados" }).click();
  await expect(page.getByText("195 itens publicados.")).toBeVisible();
  expect(requests).toBe(10);
  expect(catalog.items).toHaveLength(195);
  expect(catalog.items[194]).toMatchObject({ kind: "Série", genre: "Animação", seriesTitle: "Pica-Pau", season: 1, episode: 195 });
  expect(new Set(catalog.items.map(item => item.seriesId)).size).toBe(1);
});

test("edita Solo Leveling do Drive sem duplicar ou trocar a fonte", async ({page}) => {
  let catalog = {version:1, revision:0, items:[]};
  const items = [1,2].map(episode => ({
    id:"drive-file"+episode, driveId:"file"+episode, cloudDrive:true, kind:"Anime",
    seriesId:"cloud-series-Google Drive:fixture:Solo", seriesTitle:"SOLO LEVELING DUBLADO - TEMPORADA 1 E 2",
    season:1, episode, title:"Online HD", genre:"Google Drive", image:"/favicon.svg",
    description:"Arquivo da sua pasta no Google Drive.",
  }));
  await page.route("**/api/drive/catalog*", r => r.fulfill({json:{items}}));
  await page.route("**/api/catalog-shared", r => {
    if (r.request().method() === "POST") catalog = {...r.request().postDataJSON(),revision:catalog.revision+1};
    return r.fulfill({json:catalog});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Admin",exact:true}).first().click();
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab", {name:"Editor", exact:true}).click();
  await page.getByLabel("Buscar na biblioteca").fill("solo leveling");
  await page.getByRole("combobox",{name:"Fonte de vídeo",exact:true}).selectOption("Google Drive");
  const rows = page.locator(".curation-grid article");
  await expect(rows).toHaveCount(2);
  await rows.first().getByText("Editar").click();
  await expect(page.getByLabel("Link do vídeo",{exact:true})).toHaveCount(0);
  await page.getByLabel("Nome da série ou anime").fill("Solo Leveling");
  await page.getByLabel("Título do episódio",{exact:true}).fill("Despertar");
  await page.getByRole("combobox",{name:"Áudio",exact:true}).selectOption("pt-BR");
  await page.getByLabel("Número do episódio").fill("2");
  await page.getByText("Salvar e publicar",{exact:true}).click();
  await expect(page.getByText(/Já existe um episódio/)).toBeVisible();
  await page.getByLabel("Número do episódio").fill("1");
  await page.getByText("Salvar e publicar",{exact:true}).click();
  await expect(page.getByText("Salvo e publicado no Velyon.")).toBeVisible();
  expect(catalog.items).toEqual([]);
  expect(catalog.driveEdits).toHaveLength(2);
  await expect(rows.last()).toContainText("Solo Leveling · T1 E2");
  await expect(rows.last()).toContainText("Online HD");
  const all = page.getByLabel("Aplicar este título a todos os 2 episódios");
  await expect(all).not.toBeChecked();
  await page.getByLabel("Título do episódio",{exact:true}).fill("Solo Leveling");
  await all.check();
  await page.getByText("Salvar e publicar",{exact:true}).click();
  await expect(page.getByText("Título aplicado aos 2 episódios.")).toBeVisible();
  await expect(all).not.toBeChecked();
  expect(catalog.driveEdits.filter(e => e.episode).map(e => [e.title,e.season,e.episode]))
    .toEqual([["Solo Leveling",1,1],["Solo Leveling",1,2]]);
  await page.reload();
  await page.getByRole("button",{name:"Catálogo",exact:true}).click();
  await page.getByRole("navigation",{name:"Categorias do catálogo"}).getByRole("button",{name:"Animes",exact:true}).click();
  const anime = page.locator(".media-card").filter({hasText:"Solo Leveling"});
  await expect(anime).toHaveCount(1);
  await expect(anime).toContainText("Dublado PT-BR");
});

test("retomada preserva capa e título durante atualização do Drive",async({page})=>{
  const item={id:"drive-file1",driveId:"file1",cloudDrive:true,kind:"Anime",seriesId:"cloud-series-Solo",
    seriesTitle:"Solo",season:1,episode:1,title:"Online HD",genre:"Google Drive",image:"/raw.jpg",description:"Drive"};
  const catalog={version:1,revision:1,items:[],driveEdits:[
    {key:item.seriesId,title:"Solo",genre:"Anime",description:"Solo",audio:"",subtitles:false,image:"https://example.org/solo.jpg"},
    {key:item.id,title:"Solo Leveling",season:1,episode:1}]};
  await page.addInitScript(()=>{
    localStorage.setItem("velyon-history",'["drive-file1"]');
    localStorage.setItem("velyon-progress-drive-file1","30");
  });
  await page.route("https://example.org/solo.jpg",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg"/>'}));
  await page.route("**/api/drive/catalog*",r=>r.fulfill({json:{items:[item]}}));
  let wait;
  await page.route("**/api/catalog-shared",async r=>{await wait;await r.fulfill({json:catalog})});
  await page.goto("/");
  const card=page.locator(".resume-card");
  await expect(card).toContainText("Solo Leveling");
  // The card must only become observable with its display snapshot persisted.
  expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem("velyon-resume-edits")||"[]"))).toEqual(catalog.driveEdits);
  let release;
  wait=new Promise(resolve=>release=resolve);
  await page.reload({waitUntil:"domcontentloaded"});
  await expect(card).toContainText("Solo Leveling",{timeout:3500});
  await expect(card.locator("img")).toHaveAttribute("src",catalog.driveEdits[0].image);
  catalog.driveEdits[1].title="Novo título";
  release();
  await expect(card).toContainText("Novo título");
});
