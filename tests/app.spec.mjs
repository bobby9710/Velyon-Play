import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const origin = "https://media.velyon.test";
const brasilFull = "https://raw.githubusercontent.com/iptv-com/iptv/main/lists/brazil.m3u";
const channel = "Canal de Teste";
const m3u = [
  "#EXTM3U", '#EXTINF:-1 tvg-id="CanalTeste.br@HD" group-title="Notícias",Canal de Teste',
  origin + "/live.m3u8",
  '#EXTINF:-1 tvg-id="CanalTeste.br@HD" group-title="Notícias",Canal de Teste',
  origin + "/alternate.m3u8",
].join("\n");
const tv = page => page.getByRole("button", { name: "TV ao Vivo", exact: true }).first();
const nav = (page, name) => page.getByRole("button", { name, exact: true }).first();
const card = (page, title) => page.locator(".media-card").filter({ hasText: title }).first();
async function openFilmCatalog(page) {
  await nav(page, "Filmes").click();
  const more = page.getByRole("button", { name: "Carregar mais títulos" });
  while (await more.isVisible()) await more.click();
}
const dialog = page => page.getByRole("dialog");
const player = page => page.locator(".player-overlay");
const media = page => player(page).locator("video");
const cors = { "access-control-allow-origin": "*" };
const directTitle = {
  genre: "Teste", description: "Mídia criada para o teste.",
  image: origin + "/capa.png", license: "Teste", sourcePage: origin + "/origem",
  stream: "https://video.blender.org/velyon-fixture.mp4",
  audioLanguages: ["pt-BR"], durationMinutes: 80,
};
const directFixtures = [
  { ...directTitle, id: "longa-teste", kind: "Filme", title: "Aventura de Teste", genre: "Ficção científica" },
  ...["Episódio inicial", "Segundo episódio", "Terceiro episódio"].map((title, index) => ({
    ...directTitle, id: "serie-teste-" + (index + 1), kind: "Série", title, durationMinutes: 22,
    seriesId: "serie-teste", seriesTitle: "Série de Teste", season: 1, episode: index + 1,
  })),
];

let fixtureDir;
let mp4;

function serveMP4(route) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || "");
  if (!match) return route.fulfill({ body: mp4, contentType: "video/mp4" });
  const start = Number(match[1]);
  const stop = Math.min(match[2] ? Number(match[2]) : mp4.length - 1, mp4.length - 1);
  if (start > stop) return route.fulfill({ status: 416 });
  return route.fulfill({ status: 206, body: mp4.subarray(start, stop + 1), contentType: "video/mp4",
    headers: { "accept-ranges": "bytes", "content-range": `bytes ${start}-${stop}/${mp4.length}` } });
}

test.beforeAll(() => {
  fixtureDir = mkdtempSync(join(tmpdir(), "velyon-media-"));
  execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=blue:s=160x90:r=25",
    "-t", "12", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "50",
    "-movflags", "+faststart", join(fixtureDir, "video.mp4"),
  ]);
  mp4 = readFileSync(join(fixtureDir, "video.mp4"));
  execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-i", join(fixtureDir, "video.mp4"),
    "-c", "copy", "-f", "hls", "-hls_time", "2", "-hls_playlist_type", "vod",
    join(fixtureDir, "alternate.m3u8"),
  ]);
});
test.afterAll(() => {
  if (fixtureDir) rmSync(fixtureDir, { force: true, recursive: true });
});
test.beforeEach(async ({ page }) => {
  await page.route("**/catalog.json", route => route.fulfill({ json: { version: 1, items: directFixtures } }));
  await page.route("https://www.youtube-nocookie.com/embed/**", route =>
    route.fulfill({ contentType: "text/html", body: "<p>Player incorporado de teste</p>" }));
  await page.route("https://epg.pw/xmltv/epg_BR.xml", route => route.fulfill({ contentType: "application/xml", headers: cors, body: "<tv/>" }));
  await page.route("https://iptv-org.github.io/iptv/countries/br.m3u", route =>
    route.fulfill({ body: m3u, contentType: "audio/x-mpegurl", headers: cors }));
  await page.route(brasilFull, route => route.fulfill({ status: 503, headers: cors }));
  await page.route("https://video.blender.org/**", route => route.request().resourceType() === "media" ?
    serveMP4(route) : route.abort());
  await page.route(origin + "/**", route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (name === "capa.png") return route.abort();
    if (name === "live.m3u8") return route.fulfill({ status: 404, headers: cors });
    return route.fulfill({ path: join(fixtureDir, name), headers: cors,
      contentType: name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t" });
  });
});

test("busca sem acento, favoritos persistentes e retorno de foco", async ({ page }) => {
  await page.goto("/");
  await nav(page, "Pesquisar").click();
  await page.getByPlaceholder("Buscar filmes, séries e canais...").fill("ficcao cientifica");
  await expect(card(page, "Aventura de Teste")).toBeVisible();
  await card(page, "Aventura de Teste").click();
  await dialog(page).getByRole("button", { name: "Favoritar", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, "Aventura de Teste")).toBeFocused();
  await page.reload();
  await nav(page, "Favoritos").click();
  await expect(card(page, "Aventura de Teste")).toBeVisible();
});

test("reproduz MP4, salva progresso e avança para o próximo episódio", async ({ page }) => {
  await page.goto("/");
  await nav(page, "Séries").click();
  await card(page, "Série de Teste").click();
  await dialog(page).getByRole("button", {name:/Segundo episódio/}).click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await media(page).evaluate(video => { video.currentTime = 3; });
  await expect.poll(() => page.evaluate(() => Number(localStorage.getItem("velyon-progress-serie-teste-2")))).toBeGreaterThan(2);
  await page.keyboard.press("Escape");
  await card(page, "Série de Teste").click();
  await dialog(page).getByRole("button", {name:/Segundo episódio/}).click();
  await dialog(page).getByRole("button", { name: "Continuar", exact: true }).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(2);
  await media(page).evaluate(video => { video.currentTime = video.duration - 0.15; });
  await expect(player(page).locator("header strong")).toHaveText("Terceiro episódio");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("velyon-progress-serie-teste-2"))).toBe(null);
});

test("usa XMLTV configurável, agrupa IPTV e reproduz HLS pela fonte alternativa", async ({ page }) => {
  await page.route("https://guide.velyon.test/guide.xml", route => {
    const format = date => date.toISOString().slice(0, 19).replace(/\D/g, "") + " +0000";
    const start = format(new Date(Date.now() - 60000));
    const stop = format(new Date(Date.now() + 600000));
    return route.fulfill({ headers: cors, contentType: "application/xml",
      body: '<tv><programme channel="CanalTeste.br" start="' + start + '" stop="' + stop + '"><title>Notícias agora</title></programme></tv>' });
  });
  await page.goto("/");
  await tv(page).click();
  await page.getByRole("combobox", { name: "Lista de canais" }).selectOption("all");
  await expect(page.locator(".media-card").filter({ hasText: channel })).toHaveCount(1);
  await page.getByText("Guia de programação (EPG)", { exact: true }).click();
  await page.getByLabel("Endereço HTTPS do arquivo XMLTV").fill("https://guide.velyon.test/guide.xml");
  await page.getByRole("button", { name: "Salvar guia" }).click();
  await expect(page.getByText("Programação atualizada", { exact: true })).toBeVisible();
  await card(page, channel).click();
  await expect(dialog(page).getByText("Agora · Notícias agora")).toBeVisible();
  const alternative = page.waitForRequest(origin + "/alternate.m3u8");
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await alternative;
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await expect(player(page).getByText("AO VIVO", { exact: true })).toBeVisible();
});

test("abre no desktop com o player interno quando o MPV está indisponível", async ({ page }) => {
  await page.addInitScript(() => {
    window.__TAURI__ = { core: { invoke: () => Promise.reject(new Error("MPV indisponível")) } };
  });
  await page.goto("/");
  await openFilmCatalog(page);
  await card(page, "Aventura de Teste").click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
});

test("reabre offline após instalar o shell", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.unrouteAll({ behavior: "wait" });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "Assistir agora" })).toBeVisible();
  await nav(page, "Séries").click();
  await nav(page, "Animes").click();
  await expect(card(page, "Beyblade X")).toBeVisible();
});

test("combina provedores por edição e troca a fonte sem perder o ponto", async ({ page }) => {
  const item = {
    ...directTitle,
    id: "filme-provedor-a", kind: "Filme", title: "Filme de Validação", year: 2021,
    genre: "Teste", description: "Mídia criada para o teste.",
    image: origin + "/capa.png", license: "Mídia de teste", sourcePage: origin + "/origem",
    stream: "https://primary.velyon.test/movie.mp4",
  };
  const mirror = "https://mirror.velyon.test/movie.mp4";
  const primary = page.waitForRequest(item.stream);
  const secondary = page.waitForRequest(mirror);
  await page.route("**/catalog.json", route => route.fulfill({ json: {
    version: 1, items: [item, { id: "registro-inválido" }],
  } }));
  await page.route("**/catalog-mirrors.json", route => route.fulfill({ json: {
    version: 1, items: [
      { ...item, id: "filme-provedor-b", stream: mirror },
      { ...item, id: "remake", year: 2024, stream: "https://remake.velyon.test/movie.mp4" },
    ],
  } }));
  await page.route(item.stream, serveMP4);
  await page.route(mirror, serveMP4);
  await page.goto("/");
  await openFilmCatalog(page);
  const cards = page.locator(".media-card").filter({ hasText: item.title });
  await expect(cards).toHaveCount(2);
  await expect(card(page, "A Cozinha do Amor")).toBeVisible();
  await cards.filter({ hasText: "2021" }).click();
  await dialog(page).getByRole("button", { name: "Favoritar" }).click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await primary;
  await expect.poll(() => media(page).evaluate(v => v.currentTime)).toBeGreaterThan(0);
  await media(page).evaluate(v => { v.currentTime = 3; });
  await expect.poll(() => page.evaluate(() => Number(localStorage.getItem("velyon-progress-filme-provedor-a")) ||
    Number(localStorage.getItem("velyon-progress-filme-provedor-b")))).toBeGreaterThan(2);
  await media(page).evaluate(v => v.dispatchEvent(new Event("error")));
  await secondary;
  await expect.poll(() => media(page).evaluate(v => v.currentSrc)).toBe(mirror);
  await expect.poll(() => media(page).evaluate(v => v.currentTime)).toBeGreaterThan(2);
  await expect(player(page).locator("header strong")).toHaveText(item.title);
  await page.keyboard.press("Escape");
  await nav(page, "Favoritos").click();
  await expect(card(page, item.title)).toBeVisible();
  await card(page, item.title).click();
  await dialog(page).getByRole("button", { name: "Continuar", exact: true }).click();
  await expect.poll(() => media(page).evaluate(v => v.currentSrc)).toBe(mirror);
});

test("mantém o catálogo quando um provedor fica fora do ar", async ({ page }) => {
  const item = {
    ...directTitle,
    id: "fonte-salva", kind: "Filme", title: "Título salvo", year: 2022,
    genre: "Teste", description: "Mídia de teste.",
    image: origin + "/capa.png", license: "Mídia de teste", sourcePage: origin + "/origem",
    stream: "https://primary.velyon.test/movie.mp4",
  };
  let available = true;
  await page.route("**/catalog.json", route => available
    ? route.fulfill({ json: { version: 1, items: [item] } })
    : route.fulfill({ status: 503 }));
  await page.route("**/catalog-mirrors.json", route => route.fulfill({ json: {
    version: 1, items: [{ ...item, id: "outro-titulo", title: "Outro título", year: 2024 }],
  } }));
  await page.goto("/");
  await openFilmCatalog(page);
  await expect(card(page, item.title)).toBeVisible();
  available = false;
  await page.reload();
  await openFilmCatalog(page);
  await expect(card(page, item.title)).toBeVisible();
  await expect(card(page, "Outro título")).toBeVisible();
  await expect(card(page, "A Cozinha do Amor")).toBeVisible();
});

test("busca uma fonte nova ao esgotar as disponíveis e continua na mesma tela", async ({ page }) => {
  const original = "https://primeiro.velyon.test/episode.mp4";
  const replacement = "https://segundo.velyon.test/episode.mp4";
  const item = {
    ...directTitle,
    id: "recuperacao", kind: "Filme", title: "Recuperação automática", year: 2024,
    genre: "Teste", description: "Mídia de teste.", image: origin + "/capa.png",
    license: "Mídia de teste", sourcePage: origin + "/origem", stream: original,
  };
  let sourceFailed = false;
  await page.route("**/catalog.json", route => route.fulfill({ json: { version: 1, items: [item] } }));
  await page.route("**/catalog-mirrors.json", route => route.fulfill({ json: {
    version: 1, items: sourceFailed ? [{ ...item, id: "recuperacao-espelho", stream: replacement }] : [],
  } }));
  await page.route(original, route => {
    sourceFailed = true;
    return route.fulfill({ status: 410 });
  });
  await page.route(replacement, serveMP4);
  await page.goto("/");
  await openFilmCatalog(page);
  await card(page, item.title).click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect.poll(() => media(page).evaluate(v => v.currentSrc)).toBe(replacement);
  await expect.poll(() => media(page).evaluate(v => v.currentTime)).toBeGreaterThan(0);
  await expect(player(page).locator("header strong")).toHaveText(item.title);
});

test("carrega a grade padrão e associa somente canais confirmados", async ({ page }) => {
  const playlist = [
    "#EXTM3U",
    '#EXTINF:-1 tvg-id="RedeBrasil.br@SD" group-title="General",Rede Brasil',
    origin + "/alternate.m3u8",
    '#EXTINF:-1 tvg-id="BandNews.br@SD" group-title="News",BandNews',
    origin + "/alternate.m3u8",
  ].join("\n");
  await page.route("https://iptv-org.github.io/iptv/countries/br.m3u", route =>
    route.fulfill({ body: playlist, contentType: "audio/x-mpegurl", headers: cors }));
  await page.route("https://epg.pw/xmltv/epg_BR.xml", route => {
    const format = date => date.toISOString().slice(0, 19).replace(/\D/g, "") + " +0000";
    const start = format(new Date(Date.now() - 60000));
    const stop = format(new Date(Date.now() + 600000));
    return route.fulfill({ contentType: "application/xml", headers: cors, body: `<tv>
      <channel id="417589"><display-name>Rede Brasil HD</display-name></channel>
      <channel id="523314"><display-name>Outra emissora</display-name></channel>
      <programme channel="417589" start="${start}" stop="${stop}"><title>Programa confirmado</title></programme>
      <programme channel="523314" start="${start}" stop="${stop}"><title>Programa de outra emissora</title></programme>
    </tv>` });
  });
  await page.goto("/");
  await tv(page).click();
  await page.getByRole("combobox", { name: "Lista de canais" }).selectOption("all");
  await card(page, "Rede Brasil").click();
  await expect(dialog(page).getByText("Agora · Programa confirmado")).toBeVisible();
  await page.keyboard.press("Escape");
  await card(page, "BandNews").click();
  await expect(dialog(page).getByText("Sem programação para este canal")).toBeVisible();
});

test("reproduz canais de anime no player interno mesmo com MPV disponível", async ({ page }) => {
  await page.addInitScript(() => {
    window.velyonMpvCalls = 0;
    window.__TAURI__ = { core: { invoke: async () => { window.velyonMpvCalls++; return 0; } } };
  });
  const playlist = [
    "#EXTM3U",
    '#EXTINF:-1 tvg-id="Naruto.us@Brazil" group-title="Animation",Naruto Brazil',
    "https://jmp2.uk/indisponivel.m3u8",
    '#EXTINF:-1 tvg-id="Naruto.us@Brazil" group-title="Animation",Naruto Brazil',
    origin + "/alternate.m3u8",
    '#EXTINF:-1 tvg-id="OnePiece.us@BR" group-title="Animation",One Piece BR',
    origin + "/alternate.m3u8",
  ].join("\n");
  await page.route("https://iptv-org.github.io/iptv/countries/br.m3u", route =>
    route.fulfill({ body: playlist, contentType: "audio/x-mpegurl", headers: cors }));
  await page.goto("/");
  await nav(page, "Animes").click();
  const live = page.getByRole("region", { name: "Animes ao vivo" });
  await expect(live.getByRole("button", { name: /One Piece BR/ })).toBeVisible();
  await live.getByRole("button", { name: /Naruto Brazil/ }).click();
  await expect(dialog(page).getByText("Canal · Animation")).toBeVisible();
  await expect(dialog(page).locator('a[href*="pluto.tv"]')).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.velyonMpvCalls)).toBe(0);
  await player(page).getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("button", { name: "Dublados PT-BR" }).click();
  await expect(live).toHaveCount(0);
});

test("mostra a lista testada por padrão e ajusta os logos sem corte", async ({ page }) => {
  await page.goto("/");
  await tv(page).click();
  const scope = page.getByRole("combobox", { name: "Lista de canais" });
  await expect(scope).toHaveValue("tested");
  await expect(card(page, "Canal de Teste")).toHaveCount(0);
  await scope.selectOption("rs");
  for (const title of ["TV Passo Fundo", "Masper TV", "SOU TV", "Adesso TV"]) {
    await expect(card(page, title)).toBeVisible();
  }
  await expect(card(page, "Rede Minas")).toHaveCount(0);
  await expect(card(page, "TVE RS").locator("img")).toHaveCSS("object-fit", "contain");
  await card(page, "TV Pampa").click();
  await expect(dialog(page).locator("img")).toHaveCSS("object-fit", "contain");
  await page.keyboard.press("Escape");
  await scope.selectOption("all");
  await expect(card(page, "Canal de Teste")).toBeVisible();
});

test("mantém o usuário no player quando um sinal externo falha", async ({ page }) => {
  const playlist = ['#EXTM3U',
    '#EXTINF:-1 tvg-id="iCarly.us@BR" group-title="Series",iCarly (720p)',
    origin + "/live.m3u8"].join("\n");
  await page.route("https://iptv-org.github.io/iptv/countries/br.m3u", route =>
    route.fulfill({ body: playlist, contentType: "audio/x-mpegurl", headers: cors }));
  await page.goto("/");
  await tv(page).click();
  await page.getByRole("combobox", { name: "Lista de canais" }).selectOption("all");
  await card(page, "iCarly").click();
  await expect(dialog(page).getByRole("heading", { name: "iCarly", exact: true })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect(player(page).getByRole("status")).toHaveText("Transmissão indisponível no momento.");
  await expect(player(page).getByRole("link")).toHaveCount(0);
  await expect(player(page).getByRole("button", { name: "Tentar novamente" })).toBeVisible();
});


test("combina Brasil Full por ID, troca a fonte e conserva o cache por lista", async ({ page }) => {
  let available = true;
  const full = [
    "#EXTM3U",
    '#EXTINF:-1 tvg-id="CanalTeste.br@HD",Canal Teste Brasil (720p)',
    origin + "/alternate.m3u8",
    '#EXTINF:-1 tvg-id="TVSenado.br@SD",TV Senado',
    origin + "/alternate.m3u8",
  ].join("\n");
  await page.route("https://iptv-org.github.io/iptv/countries/br.m3u", route =>
    route.fulfill({ headers: cors, body: m3u.split("\n").slice(0, 3).join("\n") }));
  await page.route(brasilFull, route => available
    ? route.fulfill({ headers: cors, body: full })
    : route.fulfill({ status: 503, headers: cors }));
  await page.goto("/");
  await tv(page).click();
  const scope = page.getByRole("combobox", { name: "Lista de canais" });
  await scope.selectOption("full");
  await expect(page.locator(".channel-card")).toHaveCount(2);
  await card(page, channel).click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await player(page).getByRole("button", { name: "Voltar" }).click();
  await scope.selectOption("open");
  await expect(card(page, "TV Senado")).toBeVisible();
  await expect(card(page, channel)).toHaveCount(0);
  available = false;
  await page.reload();
  await tv(page).click();
  await scope.selectOption("full");
  await expect(card(page, "TV Senado")).toBeVisible();
  await scope.selectOption("all");
  await expect(page.locator(".channel-card").filter({ hasText: channel })).toHaveCount(1);
});

test("filtra curtas e exibe a fonte oficial em um player dentro do aplicativo", async ({ page }) => {
  await page.route("**/catalog.json", route => route.fulfill({ json: {
    version: 1, items: [
      { ...directTitle, id: "curta-regressao", title: "Curta de regressão", kind: "Filme", durationMinutes: 10 },
      { ...directTitle, id: "sem-dublagem", title: "Sem dublagem", kind: "Filme", audioLanguages: ["en"] },
      { ...directTitle, id: "iframe-invalido", title: "Iframe inválido", kind: "Filme", stream: undefined, youtubeId: "https://other.test" },
    ],
  } }));
  await page.goto("/");
  await openFilmCatalog(page);
  await expect(card(page, "Curta de regressão")).toHaveCount(0);
  await expect(card(page, "Sem dublagem")).toHaveCount(0);
  await expect(card(page, "Iframe inválido")).toHaveCount(0);
  await card(page, "A Cozinha do Amor").click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect(player(page).locator("iframe")).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/69wDIzrJ3wo/);
  await expect(player(page).frameLocator("iframe").getByText("Player incorporado de teste")).toBeVisible();
  expect(page.context().pages()).toHaveLength(1);
});

test("carrega o player publicado pela Band RS na própria tela", async ({ page }) => {
  await page.route("https://beyond.spalla.io/player/**", route =>
    route.fulfill({ contentType: "text/html", body: "<p>Player oficial de teste da Band</p>" }));
  await page.goto("/");
  await tv(page).click();
  await expect(page.getByRole("combobox", { name: "Lista de canais" })).toHaveValue("tested");
  await card(page, "Band RS").click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect(player(page).frameLocator("iframe").getByText("Player oficial de teste da Band")).toBeVisible();
  await expect(player(page).getByText("AO VIVO", { exact: true })).toBeVisible();
});
