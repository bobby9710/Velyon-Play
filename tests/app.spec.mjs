import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
async function openCatalog(page,name){
  const filters=page.getByRole("navigation",{name:"Categorias do catálogo"});
  if(!await filters.isVisible())await nav(page,"Catálogo").click();
  await filters.getByRole("button",{name,exact:true}).click();
}
const settingsCategory = (page, name) => page.getByRole("navigation", { name: "Categorias das configurações" })
  .getByRole("button", { name, exact: true });
const card = (page, title) => page.locator(".media-card").filter({ hasText: title }).first();
async function openFilmCatalog(page) {
  await openCatalog(page,"Filmes");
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
  { ...directTitle, id: "longa-teste", kind: "Filme", title: "Aventura de Teste", alternateTitles: ["Test Adventure"], genre: "Ficção científica" },
  ...["Episódio inicial", "Segundo episódio", "Terceiro episódio"].map((title, index) => ({
    ...directTitle, id: "serie-teste-" + (index + 1), kind: "Série", title, durationMinutes: 22,
    seriesId: "serie-teste", seriesTitle: "Série de Teste", season: 1, episode: index + 1,
  })),
];

let fixtureDir;
let mp4;

function serveMP4(route) { return serveMP4Bytes(route, mp4); }
function serveMP4Bytes(route, bytes) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || "");
  if (!match) return route.fulfill({ body: bytes, contentType: "video/mp4" });
  const start = Number(match[1]);
  const stop = Math.min(match[2] ? Number(match[2]) : bytes.length - 1, bytes.length - 1);
  if (start > stop) return route.fulfill({ status: 416 });
  return route.fulfill({ status: 206, body: bytes.subarray(start, stop + 1), contentType: "video/mp4",
    headers: { "accept-ranges": "bytes", "content-range": `bytes ${start}-${stop}/${bytes.length}` } });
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
  await openCatalog(page,"Séries");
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
  const prompt = player(page).getByRole("region", { name: "Próximo episódio" });
  await expect(prompt.getByText("Terceiro episódio")).toBeVisible();
  await prompt.getByRole("button", { name: "Cancelar" }).press("Enter");
  await expect(prompt).toHaveCount(0);
  await media(page).evaluate(video => video.dispatchEvent(new Event("ended")));
  await page.waitForTimeout(5500);
  await expect(player(page).locator("header strong")).toHaveText("Segundo episódio");
  await player(page).hover();
  await player(page).getByRole("button", {name:"Próximo episódio",exact:true}).click();
  await expect(player(page).locator("header strong")).toHaveText("Terceiro episódio", {timeout: 10000});
  await expect.poll(() => page.evaluate(() => localStorage.getItem("velyon-progress-serie-teste-2"))).toBe(null);
});

test("créditos iniciam contagem de cinco segundos sem sair de tela cheia", async ({page}) => {
  await page.route("**/catalog.json", route => route.fulfill({json:{version:1,items:directFixtures.map(item=>({...item,...(item.seriesId?{intro:{start:0,end:2},creditsStart:6}:{})}))}}));
  await page.goto("/");
  await openCatalog(page,"Séries");
  await card(page,"Série de Teste").click();
  await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>document.fullscreenElement===document.documentElement)).toBe(true);
  const skip=player(page).getByRole("button",{name:"Pular abertura"});
  await expect(skip).toBeVisible();
  const bottom=await skip.evaluate(el=>{const r=el.getBoundingClientRect();return (innerHeight-r.bottom)/innerHeight});
  expect(bottom).toBeLessThan(.23);
  await skip.click();
  await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThanOrEqual(2);
  await media(page).evaluate(v=>{v.currentTime=6.2});
  const prompt=player(page).getByRole("region",{name:"Próximo episódio"});
  await expect(prompt.getByText("Próximo episódio em 5 s")).toBeVisible();
  await expect(player(page).locator("header strong")).toHaveText("Episódio inicial");
  await expect(player(page).locator("header strong")).toHaveText("Segundo episódio",{timeout:8000});
  await expect.poll(()=>page.evaluate(()=>document.fullscreenElement===document.documentElement)).toBe(true);
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem("velyon-progress-serie-teste-1"))).toBe(null);
});

test("reconhece capítulos disponíveis no player sem editar o catálogo",async({page})=>{
  const file=join(fixtureDir,"chapters-length.mp4");
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","color=c=blue:s=32x18:r=1","-t","180","-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",file]);
  const bytes=readFileSync(file);
  await page.route("https://video.blender.org/velyon-chapters.mp4",r=>serveMP4Bytes(r,bytes));
  await page.route("**/catalog.json",r=>r.fulfill({json:{version:1,items:directFixtures.map(item=>({...item,stream:"https://video.blender.org/velyon-chapters.mp4"}))}}));
  await page.goto("/");await openCatalog(page,"Séries");await card(page,"Série de Teste").click();
  await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
  await expect.poll(()=>media(page).evaluate(v=>v.duration)).toBeGreaterThan(170);
  await media(page).evaluate(v=>{
    const track=v.addTextTrack("chapters","Capítulos","pt-BR");track.mode="hidden";
    for(const [start,end,title] of [[0,12,"Recapitulação"],[12,40,"Abertura"],[40,160,"Episódio"],[160,180,"Créditos finais"]])track.addCue(new VTTCue(start,end,title));
    v.currentTime=15;
  });
  await player(page).getByRole("button",{name:"Pular abertura"}).click();
  await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThanOrEqual(40);
  await media(page).evaluate(v=>{v.currentTime=161});
  const prompt=player(page).getByRole("region",{name:"Próximo episódio"});
  await expect(prompt).toBeVisible();await prompt.getByRole("button",{name:"Assistir agora"}).click();
  await expect(player(page).locator("header strong")).toHaveText("Segundo episódio");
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
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  await page.getByRole("combobox", { name: "Lista de canais" }).selectOption("all");
  await expect(page.locator(".media-card").filter({ hasText: channel })).toHaveCount(1);
  await expect(page.getByText("Guia de programação (EPG)", { exact: true })).toHaveCount(0);
  await page.route("**/api/catalog-shared**",route=>route.fulfill({json:{version:1,revision:1,items:[]}}));
  await nav(page,"Admin").click();
  await expect(page.getByLabel("Endereço HTTPS do arquivo XMLTV")).toHaveCount(0);
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"TV ao Vivo",exact:true}).click();
  await page.getByLabel("Endereço HTTPS do arquivo XMLTV").fill("https://guide.velyon.test/guide.xml");
  await page.getByRole("button", { name: "Salvar guia" }).click();
  await expect(page.getByText("Programação atualizada", { exact: true })).toBeVisible();
  await tv(page).click();
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  await page.getByRole("combobox", { name: "Lista de canais" }).selectOption("all");
  await expect(card(page, channel)).toContainText("Agora · Notícias agora");
  await page.getByRole("button", {name: "Informações de " + channel}).click();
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
  await openCatalog(page,"Séries");
  await openCatalog(page,"Animes");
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
    const later = format(new Date(Date.now() + 1200000));
    return route.fulfill({ contentType: "application/xml", headers: cors, body: `<tv>
      <channel id="417589"><display-name>Rede Brasil HD</display-name></channel>
      <channel id="523314"><display-name>Outra emissora</display-name></channel>
      <programme channel="417589" start="${start}" stop="${stop}"><title>Programa confirmado</title></programme>
      <programme channel="417589" start="${stop}" stop="${later}"><title>Próximo confirmado</title></programme>
      <programme channel="523314" start="${start}" stop="${stop}"><title>Programa de outra emissora</title></programme>
    </tv>` });
  });
  await page.goto("/");
  await tv(page).click();
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  await page.getByRole("combobox", { name: "Lista de canais" }).selectOption("all");
  await page.getByRole("button", { name: "Informações de " + "Rede Brasil", exact: true }).click();
  await expect(dialog(page).getByText("Agora · Programa confirmado")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Informações de " + "BandNews", exact: true }).click();
  await expect(dialog(page).getByText("Sem programação para este canal")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Programação", exact: true }).click();
  const schedule = page.getByRole("button",{name:"Assistir Rede Brasil",exact:true});
  await expect(schedule).toContainText("Programa confirmado");
  await expect(schedule).toContainText("Próximo confirmado");
  // Keep the programme names and times; the TV-card progress bar was removed.
  await expect(schedule.getByRole("progressbar")).toHaveCount(0);
});

test("reproduz canais de anime no player interno mesmo com MPV disponível", async ({ page }) => {
  await page.addInitScript(() => {
    window.velyonMpvCalls = 0;
    window.__TAURI__ = { core: { invoke: async command => { if(command==="desktop_play")window.velyonMpvCalls++; return command==="channel_fullscreen"?false:0; } } };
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
  await openCatalog(page,"Animes");
  const live = page.getByRole("region", { name: "Animes ao vivo" });
  await expect(live.getByRole("button", { name: /^One Piece BR/ })).toBeVisible();
  await live.getByRole("button", { name: /^Naruto Brazil/ }).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await expect(player(page).getByRole("button", {name:"Proporção da imagem"})).toHaveCount(0);
  // Verify the progressive uniform zoom using a real decoded 16:9 fixture.
  const scale=()=>media(page).evaluate(v=>new DOMMatrixReadOnly(getComputedStyle(v).transform).a);
  for (const [size,zoom] of [
    [{width:1280,height:720},1],
    [{width:390,height:844},1],
    [{width:1536,height:691},1/0.92],
    [{width:1280,height:724},724/720],
    [{width:1280,height:720},1],
  ]) {
    await page.setViewportSize(size);
    await expect.poll(() => player(page).locator(".smart-live-stage").boundingBox()).toMatchObject({x:0,y:0,...size});
    await expect(media(page)).toHaveCSS("object-fit","contain");
    await expect.poll(scale).toBeCloseTo(zoom,4);
    const matrix=await media(page).evaluate(v=>{const m=new DOMMatrixReadOnly(getComputedStyle(v).transform);return [m.a,m.d,m.b,m.c]});
    expect(matrix[0]).toBeCloseTo(matrix[1],5);
    expect(matrix.slice(2)).toEqual([0,0]);
  }
  // Adaptive quality/source can change the aspect ratio without recreating the video.
  await media(page).evaluate(v=>{
    Object.defineProperty(v,"videoWidth",{configurable:true,value:120});
    v.dispatchEvent(new Event("resize"));
  });
  await expect.poll(scale).toBeCloseTo(1/0.92,4);
  await media(page).evaluate(v=>{
    delete v.videoWidth;
    v.dispatchEvent(new Event("resize"));
  });
  await expect.poll(scale).toBeCloseTo(1,4);
  await expect(player(page).locator("video")).toHaveCount(1);
  await expect(player(page).locator(".smart-live-stage")).toHaveCSS("background-image",/radial-gradient/);
  expect(await page.evaluate(() => window.velyonMpvCalls)).toBe(0);
  await player(page).getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("button", { name: "Dublados PT-BR" }).click();
  await expect(live).toHaveCount(0);
});

test("mostra a lista testada por padrão e ajusta os logos sem corte", async ({ page }) => {
  await page.goto("/");
  await tv(page).click();
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  const scope = page.getByRole("combobox", { name: "Lista de canais" });
  await expect(scope).toHaveValue("curated");
  await expect(card(page, "Canal de Teste")).toHaveCount(0);
  await scope.selectOption("rs");
  for (const title of ["TV Passo Fundo", "Masper TV", "SOU TV", "Adesso TV"]) {
    await expect(card(page, title)).toBeVisible();
  }
  await expect(card(page, "Rede Minas")).toHaveCount(0);
  await expect(card(page, "TVE RS").locator("img")).toHaveCSS("object-fit", "contain");
  await page.getByRole("button", { name: "Informações de " + "TV Pampa", exact: true }).click();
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
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  await page.getByRole("combobox", { name: "Lista de canais" }).selectOption("all");
  await card(page, "iCarly").click();
  await expect(player(page).getByRole("status")).toHaveText("Canal indisponível no momento.");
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
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  const scope = page.getByRole("combobox", { name: "Lista de canais" });
  await scope.selectOption("full");
  await expect(page.locator(".channel-card")).toHaveCount(2);
  await card(page, channel).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await player(page).getByRole("button", { name: "Voltar" }).click();
  await scope.selectOption("open");
  await expect(card(page, "TV Senado")).toBeVisible();
  await expect(card(page, channel)).toHaveCount(0);
  available = false;
  await page.reload();
  await tv(page).click();
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  await scope.selectOption("full");
  await expect(card(page, "TV Senado")).toBeVisible();
  await scope.selectOption("all");
  await expect(page.locator(".channel-card").filter({ hasText: channel })).toHaveCount(1);
});

test("inclui curtas e mantém os requisitos de idioma e fonte incorporada", async ({ page }) => {
  await page.route("**/catalog.json", route => route.fulfill({ json: {
    version: 1, items: [
      { ...directTitle, id: "curta-regressao", title: "Curta de regressão", kind: "Filme", durationMinutes: 10 },
      { ...directTitle, id: "sem-dublagem", title: "Sem dublagem", kind: "Filme", audioLanguages: ["en"] },
      { ...directTitle, id: "iframe-invalido", title: "Iframe inválido", kind: "Filme", stream: undefined, youtubeId: "https://other.test" },
    ],
  } }));
  await page.goto("/");
  await openFilmCatalog(page);
  await page.getByRole("button", { name: "Até 10 minutos" }).press("Enter");
  await expect(card(page, "Curta de regressão")).toBeVisible();
  await expect(card(page, "A Cozinha do Amor")).toHaveCount(0);
  await page.getByRole("button", { name: "Até 10 minutos" }).press("Enter");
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
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  await expect(page.getByRole("combobox", { name: "Lista de canais" })).toHaveValue("curated");
  await card(page, "Band RS").press("Enter");
  await expect(player(page).frameLocator("iframe").getByText("Player oficial de teste da Band")).toBeVisible();
  await expect(player(page).getByText("AO VIVO", { exact: true })).toBeVisible();
});

test("retoma pelo cartão inicial e remove o progresso", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("velyon-history", JSON.stringify(["longa-teste"]));
    localStorage.setItem("velyon-progress-longa-teste", "4");
  });
  await page.goto("/");
  await page.getByRole("button", {name: "Continuar assistindo Aventura de Teste"}).press("Enter");
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThanOrEqual(4);
  await player(page).getByRole("button", {name: "Voltar"}).click();
  await page.getByRole("button", {name: "Remover Aventura de Teste de Continuar assistindo"}).click();
  await expect(page.getByRole("heading", {name: "Continuar assistindo"})).toHaveCount(0);
});

test("volta ao canal gaúcho selecionado na tela inicial", async ({ page }) => {
  await page.goto("/");
  await page.locator(".pending-live, .browse-shelf[aria-label='Ao vivo no RS']").first().scrollIntoViewIfNeeded();
  const region = page.getByRole("region", {name: "Ao vivo no RS"});
  const band = region.locator(".channel-card").filter({hasText: "Band RS"});
  await band.press("Enter");
  await player(page).getByRole("button", {name: "Voltar"}).press("Enter");
  await expect(band).toBeFocused();
});

test("pesquisa obras, episódios e títulos alternativos", async ({ page }) => {
  await page.goto("/");
  await nav(page, "Pesquisar").click();
  const search = page.getByLabel("Pesquisar no catálogo");
  await search.fill("serie de teste");
  await expect(page.locator(".media-card").filter({hasText: "Série de Teste"})).toHaveCount(1);
  await search.fill("teste s01e02");
  await card(page, "Segundo episódio").press("Enter");
  await expect(dialog(page).getByRole("heading", {name:"Segundo episódio"})).toBeVisible();
  await page.keyboard.press("Escape");
  await search.fill("test adventure");
  await expect(card(page, "Aventura de Teste")).toBeVisible();
  await page.getByLabel("Tipo de conteúdo").selectOption("Canal");
  await expect(card(page, "Aventura de Teste")).toHaveCount(0);
});

test("lembra a preferência de sequência, pula abertura e recomenda outra série", async ({page}) => {
  const series = directFixtures.slice(1).map(item => ({...item, intro:{start:0,end:7}}));
  const related = {...series[0], id:"outra-serie-1", seriesId:"outra-serie", seriesTitle:"Outra série"};
  await page.route("**/catalog.json", route => route.fulfill({json:{version:1,items:[...series,related]}}));
  await page.goto("/");
  await nav(page,"Configurações").click();
  const setting = page.getByRole("checkbox",{name:"Reproduzir o próximo episódio automaticamente"});
  await setting.uncheck();
  await page.reload();
  await nav(page,"Configurações").click();
  await expect(setting).not.toBeChecked();
  await openCatalog(page,"Séries");
  await card(page,"Série de Teste").click();
  await dialog(page).getByRole("button",{name:"Outra série",exact:true}).click();
  await expect(dialog(page).getByRole("button",{name:"Série de Teste",exact:true})).toBeVisible();
  await dialog(page).getByRole("button",{name:"Série de Teste",exact:true}).click();
  await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
  await player(page).getByRole("button",{name:"Pular abertura"}).press("Enter");
  await expect.poll(()=>media(page).evaluate(video=>video.currentTime)).toBeGreaterThanOrEqual(7);
  await media(page).evaluate(video=>{video.currentTime=video.duration-0.1;});
  await expect.poll(()=>media(page).evaluate(video=>video.ended)).toBe(true);
  const prompt=player(page).getByRole("region",{name:"Próximo episódio"});
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole("progressbar")).toHaveCount(0);
  await prompt.getByRole("button",{name:"Assistir agora"}).click();
  await expect(player(page).locator("header strong")).toHaveText("Segundo episódio");
});

test("valida e exporta edições mantendo os outros itens", async ({page}) => {
  await page.goto("/");
  await nav(page,"Admin").click();
  await page.getByText("Editor de catálogo",{exact:true}).click();
  await page.getByRole("button",{name:"Abrir catálogo"}).click();
  await page.getByLabel("Título",{exact:true}).fill("");
  await page.getByRole("button",{name:"Validar e exportar"}).click();
  await expect(page.locator(".catalog-editor").filter({has:page.getByText("Editor de catálogo",{exact:true})})).toContainText("Item inválido");
  await page.getByLabel("Título",{exact:true}).fill("Título revisado");
  const result = page.waitForEvent("download");
  await page.getByRole("button",{name:"Validar e exportar"}).click();
  const file = await result;
  const manifest = JSON.parse(readFileSync(await file.path(),"utf8"));
  expect(manifest.items).toEqual([{...directFixtures[0],title:"Título revisado"}, ...directFixtures.slice(1)]);
});

test("cadastra curta e episódio e impede temporada com episódio duplicado", async ({page}) => {
  await page.goto("/");
  await nav(page,"Admin").click();
  await page.getByText("Editor de catálogo",{exact:true}).click();
  await page.getByRole("button",{name:"Abrir catálogo"}).click();
  const editor = page.locator(".catalog-editor").filter({has:page.getByText("Editor de catálogo",{exact:true})});
  async function fillEntry(title, minutes) {
    for (const [label,value] of Object.entries({
      "Título":title, "Gênero":"Animação", "Sinopse":"Obra de teste",
      "Capa":directTitle.image, "Fonte de vídeo HTTPS":directTitle.stream,
      "Página da fonte":directTitle.sourcePage, "Licença ou autorização":"Teste",
      "Duração em minutos":minutes,
    })) await editor.getByLabel(label,{exact:true}).fill(value);
    await editor.getByLabel("Áudio em português do Brasil").check();
  }
  await editor.getByRole("button",{name:"Novo filme ou curta"}).click();
  await fillEntry("Curta novo","2.3");
  await editor.getByLabel("Obra ou episódio").selectOption("serie-teste-1");
  await editor.getByRole("button",{name:"Novo episódio de série"}).click();
  await fillEntry("Quarto episódio","22");
  await editor.getByLabel("Número do episódio").fill("1");
  const exportButton = editor.getByRole("button",{name:"Validar e exportar"});
  await exportButton.click();
  await expect(editor.getByRole("status")).toContainText("Episódio duplicado");
  await editor.getByLabel("Número do episódio").fill("4");
  const result = page.waitForEvent("download");
  await exportButton.click();
  const file = await result;
  const manifest = JSON.parse(readFileSync(await file.path(),"utf8"));
  expect(manifest.items.slice(-2)).toMatchObject([
    {title:"Curta novo", durationMinutes:2.3, kind:"Filme"},
    {title:"Quarto episódio", seriesId:"serie-teste", season:1, episode:4},
  ]);
});

test("confere uma revisão na navegação, aplica e restaura o catálogo", async ({page}) => {
  await page.goto("/");
  const editor = page.locator(".catalog-editor").filter({has:page.getByText("Editor de catálogo",{exact:true})});
  await nav(page,"Admin").click();
  await editor.getByText("Editor de catálogo",{exact:true}).click();
  await editor.getByRole("button",{name:"Abrir catálogo"}).click();
  await editor.getByLabel("Título",{exact:true}).fill("Revisão de catálogo");
  await editor.getByRole("button",{name:"Preparar prévia"}).click();
  await editor.getByRole("button",{name:"Ver catálogo na aba Filmes"}).click();
  await expect(card(page,"Revisão de catálogo")).toBeVisible();
  await nav(page,"Admin").click();
  await editor.getByRole("button",{name:"Aplicar neste dispositivo"}).click();
  await page.reload();
  await openCatalog(page,"Filmes");
  await expect(card(page,"Revisão de catálogo")).toBeVisible();
  await nav(page,"Admin").click();
  await editor.getByText("Editor de catálogo",{exact:true}).click();
  await editor.getByRole("button",{name:"Restaurar catálogo anterior"}).click();
  await nav(page,"Pesquisar").click();
  const search = page.getByLabel("Pesquisar no catálogo");
  await search.fill("Aventura de Teste");
  await expect(card(page,"Aventura de Teste")).toBeVisible();
  await search.fill("Revisão de catálogo");
  await expect(card(page,"Revisão de catálogo")).toHaveCount(0);
});

test("mantém favoritos separados e preserva o perfil principal", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("velyon-favorites", JSON.stringify(["longa-teste"])));
  await page.reload();
  await page.getByRole("button", {name:"Trocar perfil", exact:true}).click();
  await page.getByRole("button", {name:"Adicionar perfil"}).click();
  await page.getByLabel("Nome do perfil").fill("Sala");
  await page.getByRole("button", {name:"Salvar perfil"}).click();
  await page.getByRole("button", {name:"Usar perfil Sala"}).click();
  await nav(page, "Favoritos").click();
  await expect(card(page, "Aventura de Teste")).toHaveCount(0);
  await page.getByRole("button", {name:"Trocar perfil", exact:true}).click();
  await page.getByRole("button", {name:"Usar perfil Principal"}).click();
  await nav(page, "Favoritos").click();
  await expect(card(page, "Aventura de Teste")).toBeVisible();
});

test("transfere favoritos e retomada para outro aparelho pelo arquivo de perfil", async ({page,browser}) => {
  await page.addInitScript(() => {
    localStorage.setItem("velyon-favorites",JSON.stringify(["longa-teste"]));
    localStorage.setItem("velyon-history",JSON.stringify(["longa-teste"]));
    localStorage.setItem("velyon-progress-longa-teste","3");
  });
  await page.goto("/");
  await nav(page,"Configurações").click();
  await settingsCategory(page, "Conta e dados").click();
  await page.getByText("Backup do perfil ativo",{exact:true}).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button",{name:"Exportar perfil ativo"}).click();
  const file = await download;
  const payload = readFileSync(await file.path());
  const other = await browser.newPage({baseURL:"http://127.0.0.1:4173"});
  try {
    await other.route("**/catalog.json",route=>route.fulfill({json:{version:1,items:directFixtures}}));
    await other.goto("/");
    await nav(other,"Configurações").click();
    await settingsCategory(other, "Conta e dados").click();
    await other.getByText("Backup do perfil ativo",{exact:true}).click();
    other.once("dialog",confirm=>confirm.accept());
    await other.getByLabel("Importar dados para o perfil ativo").setInputFiles({
      name:"perfil.json", mimeType:"application/json", buffer:payload,
    });
    await expect(other.getByRole("button",{name:"Continuar assistindo Aventura de Teste"})).toBeVisible();
    await nav(other,"Favoritos").click();
    await expect(card(other,"Aventura de Teste")).toBeVisible();
  } finally { await other.close(); }
});

test("Kids restringe catálogo, busca e episódios aos vídeos aprovados e exige PIN para sair", async ({ page }) => {
  const episodes = ["História da amizade", "Episódio fora do Kids", "História da paciência"].map((title, index) => ({
    ...directTitle, id: "shared-kids-" + index, kind: "Série", seriesId: "shared-series-kids-fixture",
    seriesTitle: "Histórias de teste", title, genre: "Histórias", season: 1, episode: index + 1, kidsApproved: index !== 1,
  }));
  const youtube = {
    ...directTitle, stream: undefined, id: "shared-kids-musical", kind: "Filme", title: "Musical de teste",
    genre: "Músicas", youtubeId: "aqz-KE-bpKQ", kidsApproved: true,
  };
  await page.route("**/api/catalog-shared", route => route.fulfill({
    json: { version: 1, revision: 1, items: [...episodes, youtube] },
  }));

  await page.goto("/");
  await nav(page, "Pesquisar").click();
  await page.getByLabel("Pesquisar no catálogo").fill("Aventura de Teste");
  await card(page, "Aventura de Teste").click();
  await dialog(page).getByRole("button", { name: "Aprovar para o Kids neste dispositivo" }).click();
  await dialog(page).getByRole("button", { name: "Fechar", exact: true }).click();

  const settings = async () => {
    await nav(page, "Configurações").click();
    await settingsCategory(page, "Velyon Kids").click();
  };
  await settings();
  await page.getByLabel("PIN para sair do Kids").fill("2580");
  await page.getByRole("button", { name: "Criar perfil Kids" }).click();
  await expect(page.getByText("Perfil Kids criado.")).toBeVisible();
  await nav(page, "Kids").click();

  const kids = page.getByRole("heading", { name: "Velyon Kids" });
  await expect(kids).toBeVisible();
  await expect(card(page, "Aventura de Teste")).toBeVisible();
  await expect(card(page, "Musical de teste")).toHaveCount(0);
  await expect(tv(page)).toHaveCount(0);
  await expect(nav(page, "Configurações")).toHaveCount(0);
  await card(page, "Histórias de teste").click();
  await expect(dialog(page).getByRole("button", { name: /E1.*História da amizade/ })).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: /E3.*História da paciência/ })).toBeVisible();
  await expect(dialog(page).getByText("Episódio fora do Kids")).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Mais informações" }).click();
  await expect(dialog(page).getByRole("link", { name: "Fonte original" })).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect(player(page)).toBeVisible();
  await media(page).evaluate(video => video.dispatchEvent(new Event("ended")));
  await expect(player(page).locator("header")).toContainText("História da amizade");
  await player(page).getByRole("button", { name: "Voltar" }).click();
  await nav(page, "Pesquisar").click();
  await page.getByLabel("Pesquisar no catálogo").fill("episodio fora do kids");
  await expect(page.getByRole("status").filter({hasText:/^0 resultados$/})).toBeVisible();
  await expect(card(page, "Episódio fora do Kids")).toHaveCount(0);

  await page.reload();
  await expect(kids).toBeVisible();
  await page.getByRole("button", { name: "Trocar perfil Kids" }).click();
  await expect(page.getByRole("button", { name: "Usar perfil Principal" })).toHaveCount(0);
  await page.getByLabel("PIN do responsável").fill("0000");
  await page.getByRole("button", { name: "Confirmar saída" }).click();
  await expect(page.getByRole("alert")).toHaveText("PIN incorreto.");
  await page.getByLabel("PIN do responsável").fill("2580");
  await page.getByRole("button", { name: "Confirmar saída" }).click();
  await expect(page.getByRole("heading", { name: "Quem vai assistir?" })).toBeVisible();
  await page.getByRole("button", { name: "Usar perfil Principal" }).click();
  await expect(nav(page, "Configurações")).toBeVisible();

  await settings();
  await page.getByLabel("Permitir vídeos aprovados do YouTube no Kids").check();
  await nav(page, "Kids").click();
  await card(page, "Musical de teste").click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  const frame = player(page).locator("iframe");
  await expect(frame).toHaveAttribute("src", /[?&]rel=0/);
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation");
});

test.describe("Kids no celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("permite entrar no Kids pelo menu e acessar a saída na barra inferior", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await nav(page, "Configurações").click();
    await settingsCategory(page, "Velyon Kids").click();
    await page.getByLabel("PIN para sair do Kids").fill("2468");
    await page.getByRole("button", { name: "Criar perfil Kids" }).click();
    await expect(page.getByText("Perfil Kids criado.")).toBeVisible();

    await page.getByRole("button", { name: "Abrir menu" }).click();
    await nav(page, "Kids").click();
    await expect(page.getByRole("heading", { name: "Velyon Kids" })).toBeVisible();
    const bottom = page.getByRole("navigation", { name: "Navegação principal" });
    await expect(bottom.getByRole("button", { name: "TV", exact: true })).toHaveCount(0);
    await bottom.getByRole("button", { name: "Sair do Kids" }).click();
    await page.getByLabel("PIN do responsável").fill("2468");
    await page.getByRole("button", { name: "Confirmar saída" }).click();
    await page.getByRole("button", { name: "Usar perfil Principal" }).click();
    await expect(bottom.getByRole("button", { name: "TV", exact: true })).toBeVisible();
  });
});

test("explora o destaque e avança pelas fileiras da tela inicial", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const spotlight = page.getByRole("region", { name: "Destaques", exact: true });
  const title = spotlight.getByRole("heading");
  const initial = await title.textContent();
  await spotlight.getByRole("button", { name: "Próximo destaque" }).click();
  await expect(title).not.toHaveText(initial);
  await expect(spotlight.getByRole("button", { pressed: true })).toHaveCount(1);
  await spotlight.getByRole("button", { name: "Destaque anterior" }).click();
  await expect(title).toHaveText(initial);

  await page.locator(".pending-live, .browse-shelf[aria-label='Ao vivo no RS']").first().scrollIntoViewIfNeeded();
  const regional = page.getByRole("region", { name: "Ao vivo no RS", exact: true });
  const rail = regional.locator(".media-grid");
  const previous = regional.getByRole("button", { name: "Voltar em Ao vivo no RS" });
  await expect(previous).toHaveAttribute("aria-disabled", "true");
  await regional.getByRole("button", { name: "Avançar em Ao vivo no RS" }).click();
  await expect.poll(() => rail.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await previous.click();
  await expect.poll(() => rail.evaluate(element => element.scrollLeft)).toBe(0);

  await page.getByRole("button", { name: "Abrir pesquisa" }).click();
  await expect(page.getByRole("heading", { name: "Pesquisar", exact: true })).toBeVisible();
  await expect(page.getByLabel("Pesquisar no catálogo")).toBeFocused();
});

test("Smart TV mantém o foco visível e navega pelo controle direcional", async ({ page }) => {
  await page.addInitScript(() => { window.tizen = {}; });
  await page.goto("/");
  const sidebar = page.getByRole("navigation", { name: "Menu do Velyon" });
  await expect(sidebar.getByRole("button", { name: "Início" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const live = sidebar.getByRole("button", { name: "TV ao Vivo" });
  await expect(live).toBeFocused();
  await expect(live).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "TV ao Vivo" })).toBeVisible();
});

test("carrossel avança com o ponteiro sobre o destaque e permite pausar e retomar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto("/");
  const spotlight = page.getByRole("region", { name: "Destaques" });
  const title = spotlight.getByRole("heading");
  const initial = await title.textContent();
  await spotlight.hover();
  await page.clock.runFor(8100);
  await expect(title).not.toHaveText(initial);
  await spotlight.getByRole("button", { name: "Pausar destaques" }).click();
  const paused = await title.textContent();
  await page.clock.runFor(16_000);
  await expect(title).toHaveText(paused);

  await spotlight.getByRole("button", { name: "Iniciar rotação dos destaques" }).click();
  await page.clock.runFor(8100);
  await expect(title).not.toHaveText(paused);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("velyon-spotlight")))).toEqual({ mode: "on", seconds: 8 });
});

test("configurações separam opções e guardam a velocidade do carrossel", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/");
  const title = page.getByRole("region", { name: "Destaques" }).getByRole("heading");
  const initial = await title.textContent();
  await page.clock.runFor(9000);
  await expect(title).toHaveText(initial);
  await nav(page, "Configurações").click();
  await expect(settingsCategory(page, "Reprodução e início")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Painel administrativo do catálogo", { exact: true })).toBeHidden();
  await page.getByLabel("Rotação dos destaques").selectOption("on");
  await page.getByLabel("Tempo por destaque").selectOption("5");
  await settingsCategory(page, "Catálogo e acervo").click();
  await expect(page.getByText("Acervo e fontes", { exact:true })).toBeVisible();
  await expect(settingsCategory(page, "Perfis")).toHaveCount(0);
  await expect(page.getByText("Painel administrativo do catálogo", { exact:true })).toHaveCount(0);
  await expect(page.getByText("Editor de catálogo", { exact:true })).toHaveCount(0);
  await expect(page.getByLabel("Rotação dos destaques")).toBeHidden();

  await page.reload();
  const restored = await title.textContent();
  await page.clock.runFor(5100);
  await expect(title).not.toHaveText(restored);
  await nav(page, "Configurações").click();
  await expect(page.getByLabel("Tempo por destaque")).toHaveValue("5");
  await page.getByLabel("Rotação dos destaques").selectOption("off");
  await expect(page.getByLabel("Tempo por destaque")).toBeDisabled();
});

test("seletor permite criar, trocar e personalizar perfis sem perder favoritos", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("velyon-favorites", JSON.stringify(["longa-teste"])));
  await page.reload();
  await page.getByRole("button", { name: "Trocar perfil", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Quem vai assistir?" })).toBeVisible();
  await page.getByRole("button", { name: "Adicionar perfil" }).click();
  await page.getByLabel("Nome do perfil").fill("Sala");
  await page.getByRole("group", { name: "Categorias de avatar" }).getByRole("button", { name: "Ícones" }).click();
  await page.getByRole("button", { name: "Avatar oceano" }).click();
  await page.getByRole("button", { name: "Salvar perfil" }).click();
  await page.getByRole("button", { name: "Usar perfil Sala" }).click();
  await nav(page, "Favoritos").click();
  await expect(card(page, "Aventura de Teste")).toHaveCount(0);

  const nextTab = await context.newPage();
  try {
    await nextTab.route("**/catalog.json", route => route.fulfill({ json: { version: 1, items: directFixtures } }));
    await nextTab.goto("/");
    await expect(nextTab.getByRole("heading", { name: "Quem vai assistir?" })).toBeVisible();
    await nextTab.getByRole("button", { name: "Gerenciar perfis" }).click();
    await nextTab.getByRole("button", { name: "Editar perfil Principal" }).click();
    await nextTab.getByLabel("Nome do perfil").fill("Robert");
    await nextTab.getByRole("group", { name: "Categorias de avatar" }).getByRole("button", { name: "Ícones" }).click();
    await nextTab.getByRole("button", { name: "Avatar coral" }).click();
    await nextTab.getByRole("button", { name: "Salvar perfil" }).click();
    await nextTab.getByRole("button", { name: "Concluir" }).click();
    const renamed = nextTab.getByRole("button", { name: "Usar perfil Robert" });
    await expect(renamed.locator(".profile-avatar")).toHaveAttribute("data-color", "coral");
    await renamed.click();
    await nav(nextTab, "Favoritos").click();
    await expect(card(nextTab, "Aventura de Teste")).toBeVisible();
  } finally { await nextTab.close(); }
});

test("abre o seletor em uma nova sessão de TV e aceita as setas do controle", async ({ page }) => {
  await page.addInitScript(() => {
    window.tizen = {};
    localStorage.setItem("velyon-profiles", JSON.stringify([
      { id: "a0a00000-0000-4000-8000-000000000001", name: "Sala" },
    ]));
  });
  await page.goto("/");
  const principal = page.getByRole("button", { name: "Usar perfil Principal" });
  const sala = page.getByRole("button", { name: "Usar perfil Sala" });
  await expect(principal).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(sala).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Trocar perfil", exact: true })).toHaveAttribute("title", "Perfil ativo: Sala");
});

const portraitPixel = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

test("escolhe um retrato por categoria e mantém o personagem após recarregar", async ({ page }) => {
  await page.route("https://static.tvmaze.com/**", route => route.fulfill({ contentType: "image/gif", body: portraitPixel }));
  await page.route("https://media.harrypotterfanzone.com/**", route => route.fulfill({ contentType: "image/gif", body: portraitPixel }));
  await page.route("https://img.icons8.com/**", route => route.fulfill({ contentType: "image/gif", body: portraitPixel }));
  await page.goto("/");
  await page.getByRole("button", { name: "Trocar perfil", exact: true }).click();
  await page.getByRole("button", { name: "Gerenciar perfis" }).click();
  await page.getByRole("button", { name: "Editar perfil Principal" }).click();
  const categories = page.getByRole("group", { name: "Categorias de avatar" });
  await categories.getByRole("button", { name: "Filmes" }).click();
  await expect(page.getByRole("button", { name: "Avatar de Hermione Granger" })).toBeVisible();
  await categories.getByRole("button", { name: "Séries" }).click();
  await expect(page.getByRole("button", { name: "Avatar de Eleven" })).toBeVisible();
  await categories.getByRole("button", { name: "Doramas" }).click();
  await expect(page.getByRole("button", { name: "Avatar de Yoon Se-ri" })).toBeVisible();
  await categories.getByRole("button", { name: "Desenhos" }).click();
  await expect(page.getByRole("button", { name: "Avatar de Pica-Pau" })).toBeVisible();
  await categories.getByRole("button", { name: "Animes" }).click();
  await page.getByLabel("Buscar por personagem ou obra").fill("pokemon");
  await expect(page.getByRole("button", { name: "Avatar de Naruto Uzumaki" })).toHaveCount(0);
  const pikachu = page.getByRole("button", { name: "Avatar de Pikachu" });
  await pikachu.click();
  await expect(pikachu).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Salvar perfil" }).click();
  await page.getByRole("button", { name: "Voltar ao Velyon" }).click();
  await page.reload();
  const portrait = page.locator('.profile-chip [data-character="pikachu"] img');
  await expect(portrait).toHaveAttribute("src", /static\.tvmaze\.com\/uploads\/images\/medium_portrait\/562\/1405010\.jpg$/);
  await expect.poll(() => portrait.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
});

test("Kids oferece personagens infantis e desconsidera escolhas antigas de capas", async ({ page }) => {
  await page.route("https://img.icons8.com/**", route => route.fulfill({ contentType: "image/gif", body: portraitPixel }));
  const kidId = "12345678-1234-1234-1234-123456789abc";
  await page.addInitScript(id => {
    sessionStorage.setItem("velyon-profile-chosen", "1");
    if (!localStorage.getItem("velyon-profiles")) {
      localStorage.setItem("velyon-main-profile", JSON.stringify({ name: "Principal", avatar: { mediaId: "old-cover" } }));
      localStorage.setItem("velyon-profiles", JSON.stringify([{ id, name: "Kids", kids: true, avatar: { characterId: "eleven" } }]));
    }
  }, kidId);
  await page.goto("/");
  await expect(page.locator(".profile-chip img")).toHaveCount(0);
  await page.getByRole("button", { name: "Trocar perfil", exact: true }).click();
  await expect(page.getByRole("button", { name: "Usar perfil Kids" }).locator("img")).toHaveCount(0);
  await page.getByRole("button", { name: "Gerenciar perfis" }).click();
  await page.getByRole("button", { name: "Editar perfil Kids" }).click();
  const categories = page.getByRole("group", { name: "Categorias de avatar" });
  await expect(categories.getByRole("button", { name: "Séries", exact: true })).toHaveCount(0);
  await categories.getByRole("button", { name: "Desenhos" }).click();
  await page.getByRole("button", { name: "Avatar de Pica-Pau" }).click();
  await page.getByRole("button", { name: "Salvar perfil" }).click();
  await page.getByRole("button", { name: "Concluir" }).click();
  await page.getByRole("button", { name: "Usar perfil Kids" }).click();
  await expect(page.locator('.profile-chip [data-character="pica-pau"] img')).toBeVisible();
});

test("carrossel usa arte própria em Full HD e a prateleira usa pôster vertical", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://m.media-amazon.com/images/S/pv-target-images/**", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="100%" height="100%" fill="navy"/></svg>',
  }));
  await page.route("https://m.media-amazon.com/images/M/**", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720"/>',
  }));
  await page.goto("/");
  const spotlight = page.getByRole("region", { name: "Destaques" });
  await spotlight.getByRole("button", { name: "Destacar Três Espiãs Demais: O Filme" }).click();
  const image = spotlight.locator(".hero-art img");
  await expect(image).toHaveAttribute("src", /media-amazon\.com/);
  await expect(image).toBeVisible();
  expect(await image.evaluate(element => [element.naturalWidth, element.naturalHeight])).toEqual([1920, 1080]);
  const posterShell = page.locator(".home-poster").filter({hasText:"Três Espiãs Demais: O Filme"}).first();
  await posterShell.scrollIntoViewIfNeeded();
  const poster = posterShell.locator("img");
  await expect(poster).toBeVisible();
  await expect(poster).toHaveAttribute("src", /media-amazon\.com\/images\/M\//);
  await expect.poll(() => poster.evaluate(el => el.naturalHeight)).toBe(720);
  await expect(poster).toHaveCSS("object-fit", "contain");
});

test("capas horizontais preservam as laterais se o pôster falhar", async ({ page }) => {
  await page.route("https://m.media-amazon.com/images/M/**", route => route.abort());
  await page.route("**/vi/69wDIzrJ3wo/mqdefault.jpg", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"/>',
  }));
  await page.goto("/");
  const card = page.locator(".home-poster").filter({hasText:"A Cozinha do Amor"}).first();
  await card.scrollIntoViewIfNeeded();
  await expect(card.locator(".wide .poster-fill")).toBeVisible();
  await expect(card.locator("img")).toHaveCSS("object-fit", "contain");
  await expect(card.locator("img")).toHaveAttribute("src", /mqdefault\.jpg$/);
  await expect(card.locator(".media-title")).toBeVisible();
  for (const width of [1280, 390]) {
    await page.setViewportSize({width, height: 800});
    const box = await card.boundingBox();
    expect(box.width / box.height).toBeCloseTo(2 / 3, 2);
  }

});

test("carrossel volta à capa quando a arte falha e a versão maior é só um placeholder", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://m.media-amazon.com/images/S/pv-target-images/**", route => route.abort());
  await page.route("https://i.ytimg.com/vi/zj3f0uvaLEU/maxresdefault.jpg", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"/>',
  }));
  await page.route("https://i.ytimg.com/vi/zj3f0uvaLEU/hqdefault.jpg", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"/>',
  }));
  await page.goto("/");
  const spotlight = page.getByRole("region", { name: "Destaques" });
  await spotlight.getByRole("button", { name: "Destacar Três Espiãs Demais: O Filme" }).click();
  const image = spotlight.locator(".hero-art img");
  await expect(image).toHaveAttribute("src", /zj3f0uvaLEU\/hqdefault\.jpg$/);
  await expect(image).toBeVisible();
});

test("TV usa a programação e volta para o menu pelas setas", async ({ page }) => {
  await page.goto("/?tv=1");
  await expect(nav(page, "Início")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const grid = page.locator(".schedule-view");
  await expect(grid).toBeVisible();
  const rows=grid.locator(".lg-row");
  await expect(rows.first()).toBeVisible();
  await rows.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await grid.getByRole("button", { name: "Canais", exact: true }).click();
  await expect(page.locator(".live-schedule")).toHaveCount(0);
});

test("troca canal indisponível dentro da busca com CH e setas", async ({ page }) => {
  const body = ["#EXTM3U", ...["Sul Um", "Norte", "Sul Dois"].flatMap((name, index) => [
    '#EXTINF:-1 tvg-id="local' + index + '.br" group-title="News",Teste ' + name,
    origin + "/live.m3u8?channel=" + index,
  ])].join("\n");
  await page.route("https://iptv-org.github.io/iptv/countries/br.m3u", route =>
    route.fulfill({ body, contentType: "audio/x-mpegurl", headers: cors }));
  await page.route(origin + "/live.m3u8?*", route => route.fulfill({ status: 404, headers: cors }));
  await page.goto("/?tv=1");
  await tv(page).click();
  await page.getByRole("button", {name:"Canais", exact:true}).click();
  await page.getByRole("combobox", { name: "Lista de canais" }).selectOption("all");
  await page.getByPlaceholder("Buscar canal...").fill("Teste Sul");
  await card(page, "Teste Sul Um").click();
  await expect(player(page).getByRole("status")).toContainText("indisponível");
  await page.keyboard.press("ArrowDown");
  await expect(player(page).locator("header")).toContainText("Teste Sul Dois");
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { keyCode: 427 })));
  await expect(player(page).locator("header")).toContainText("Teste Sul Um");
  await page.keyboard.press("PageDown");
  await expect(player(page).locator("header")).toContainText("Teste Sul Dois");
});

async function playRadio(page) {
  const wav = execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i",
    "sine=frequency=330:duration=30", "-ar", "8000", "-f", "wav", "pipe:1"]);
  for (const url of ["https://cast4.audiostream.com.br:2653/mp3", "https://radio.truckers.fm/"]) {
    await page.route(url, route => route.fulfill({ contentType: "audio/wav", body: wav }));
  }
  await page.goto("/");
  await nav(page, "Rádio").click();
  await page.getByRole("button", {name: "Ouvir rádio"}).click();
  await expect(page.getByRole("button", {name: "Pausar rádio"})).toBeVisible();
}

test("rádio mantém a mesma transmissão entre abas e fecha ao iniciar filme", async ({ page }) => {
  await playRadio(page);
  const audio = await page.locator("audio").elementHandle();
  await openFilmCatalog(page);
  const mini = page.getByLabel("Miniplayer de rádio");
  await expect(mini).toBeVisible();
  await expect.poll(() => audio.evaluate(a => a.isConnected && !a.paused)).toBe(true);
  await mini.getByRole("button", {name:"Próxima estação"}).click();
  await expect(mini).toContainText("Truckers FM");
  await mini.getByRole("button", {name:"Pausar rádio"}).click();
  expect(await audio.evaluate(a => a.hasAttribute("src"))).toBe(false);
  await mini.getByRole("button", {name:"Ouvir rádio"}).click();
  await mini.getByRole("button", {name:/Abrir rádio/}).click();
  await expect(page.getByRole("button", {name:"Pausar rádio"})).toBeVisible();
  await openFilmCatalog(page);
  await card(page, "Aventura de Teste").click();
  await dialog(page).getByRole("button", {name:"Assistir", exact:true}).click();
  await expect(player(page)).toBeVisible();
  expect(await audio.evaluate(a => a.paused && !a.hasAttribute("src"))).toBe(true);
  await expect(mini).toHaveCount(0);
});

for (const drive of [false, true]) {
  test("velocidade e atalhos em " + (drive ? "Drive simulado" : "vídeo direto"), async ({page}) => {
    if (drive) {
      await page.route("**/api/drive/catalog", route => route.fulfill({json: {items:[
        {...directTitle, stream: undefined, title:"Acervo local", id:"drive-one", driveId:"one", kind:"Filme"}
      ]}}));
      await page.route("**/api/drive/video/one", serveMP4);
    }
    await page.goto("/");
    await openFilmCatalog(page);
    await card(page, drive ? "Acervo local" : "Aventura de Teste").click();
    await dialog(page).getByRole("button", {name:"Assistir", exact:true}).click();
    const video = media(page);
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0);
    await page.keyboard.press("k");
    await expect(video).toHaveJSProperty("paused", true);
    await page.keyboard.press("l");
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThanOrEqual(10);
    await page.keyboard.press("j");
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeLessThan(2);
    await page.getByLabel("Velocidade").selectOption("1.5");
    await expect(video).toHaveJSProperty("playbackRate", 1.5);
  });
}

test("temporizador de rádio interrompe o áudio durante a navegação", async ({page}) => {
  await page.clock.install();
  await playRadio(page);
  await page.getByLabel("Desligar em").selectOption("15");
  await nav(page, "Favoritos").click();
  await page.clock.fastForward(15 * 60_000 + 500);
  await expect(page.getByLabel("Miniplayer de rádio")).toContainText("Temporizador encerrado");
  await expect(page.locator("audio")).not.toHaveAttribute("src", /.+/);
  await page.getByLabel("Fechar rádio").click();
  await expect(page.locator("audio")).toHaveCount(0);
});

test("player no celular oculta controles, troca episódio por gesto e acompanha a rotação", async ({page}) => {
  await page.addInitScript(() => { Element.prototype.requestFullscreen = async () => {}; });
  await page.goto("/");
  await openCatalog(page,"Séries");
  await card(page, "Série de Teste").click();
  await dialog(page).getByRole("button", {name:"Assistir", exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  await expect(media(page)).toHaveCSS("object-fit","contain");
  await expect(player(page)).toHaveClass(/controls-hidden/, {timeout:6500});

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[{x:305,y:400}]});
    await cdp.send("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[{x:165,y:402}]});
    await cdp.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
  } finally {
    await cdp.detach();
  }
  await expect(player(page).locator("header strong")).toHaveText("Segundo episódio");
  await page.setViewportSize({width:844,height:390});
  await expect.poll(() => player(page).boundingBox()).toMatchObject({x:0,y:0,width:844,height:390});
  await page.mouse.move(350,150);
  await expect(player(page)).not.toHaveClass(/controls-hidden/);
  await player(page).getByRole("combobox",{name:"Escolher episódio"}).selectOption("serie-teste-3");
  await expect(player(page).locator("header strong")).toHaveText("Terceiro episódio");
});

test("controle de TV troca canais com player do YouTube incorporado", async ({page}) => {
  const channels = ["YouTube Teste Sul Um", "YouTube Teste Sul Dois"].map((title, index) => ({
    ...directTitle, stream:undefined, title, id:"yt-live-"+index, kind:"Canal",
    youtubeId: index ? "bbbbbbbbbbb" : "aaaaaaaaaaa",
  }));
  await page.route("**/catalog.json", route => route.fulfill({json:{version:1,items:[...directFixtures,...channels]}}));
  await page.goto("/?tv=1");
  await nav(page,"Pesquisar").click();
  await page.getByLabel("Pesquisar no catálogo").fill("YouTube Teste Sul");
  await card(page,channels[0].title).press("Enter");
  await expect(player(page).locator("iframe")).toHaveAttribute("src", /embed\/aaaaaaaaaaa/);
  await page.keyboard.press("ArrowDown");
  await expect(player(page).locator("iframe")).toHaveAttribute("src", /embed\/bbbbbbbbbbb/);
  await page.keyboard.press("ArrowUp");
  await expect(player(page).locator("iframe")).toHaveAttribute("src", /embed\/aaaaaaaaaaa/);
});

test("miniplayer de música mantém o mesmo vídeo ao navegar e expandir", async ({page}) => {
  const song = {...directTitle,id:"musica-teste",kind:"Filme",genre:"Musical",title:"Música de Teste",durationMinutes:4};
  await page.route("**/catalog.json", route => route.fulfill({json:{version:1,items:[...directFixtures,song]}}));
  await page.goto("/");
  await nav(page,"Música").click();
  await page.getByRole("button",{name:"Tocar Música de Teste",exact:true}).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await media(page).evaluate(video => video.dataset.persisted = "yes");
  await player(page).getByRole("button",{name:"Minimizar música"}).click();
  const dock = page.getByRole("complementary",{name:"Miniplayer de música"});
  await expect(dock).toBeVisible();
  const favorite=dock.getByRole("button",{name:"Favoritar música",exact:true});
  await expect(favorite).toHaveAttribute("aria-pressed","false");
  await favorite.click();
  await expect(dock.getByRole("button",{name:"Remover música dos favoritos"})).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".vm-library")).toContainText("Música de Teste");
  await expect(media(page)).toHaveAttribute("data-persisted","yes");
  await dock.getByLabel("Controle de volume").click();
  const volume=dock.getByRole("slider",{name:"Volume"});
  await volume.fill("36");
  await expect(media(page)).toHaveJSProperty("volume",0.36);
  await dock.getByLabel("Silenciar").click();
  await expect(media(page)).toHaveJSProperty("muted",true);
  await dock.getByLabel("Ativar som").click();
  await expect(media(page)).toHaveJSProperty("volume",0.36);
  await dock.getByLabel("Controle de volume").click();
  const handle=await dock.getByLabel("Mover miniplayer").boundingBox();
  await page.mouse.move(handle.x+14,handle.y+15);
  await page.mouse.down();
  await page.mouse.move(1,1,{steps:6});
  await page.mouse.up();
  const box=await page.locator(".music-dock").boundingBox();
  expect(box.x).toBeLessThan(12);
  expect(box.y).toBeLessThan(12);
  await dock.getByLabel("Mover miniplayer").press("ArrowRight");
  expect((await page.locator(".music-dock").boundingBox()).x).toBeGreaterThan(30);
  await dock.getByLabel("Mover miniplayer").press("ArrowDown");

  const moved=await dock.getByLabel("Mover miniplayer").boundingBox();
  await page.mouse.move(moved.x+10,moved.y+10);
  await page.mouse.down();
  await page.mouse.move(1180,620,{steps:5});
  await page.mouse.up();
  const originalSize=page.viewportSize();
  for(const size of [{width:360,height:760},{width:640,height:360},originalSize]){
    await page.setViewportSize(size);
    await expect(dock.getByRole("slider",{name:"Progresso"})).toBeVisible();
    await expect(dock.getByRole("button",{name:"Expandir"})).toBeInViewport({ratio:1});
    await expect(dock.getByRole("button",{name:"Remover música dos favoritos"})).toBeInViewport({ratio:1});
    expect(await dock.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  }
  await nav(page,"Início").click();
  await expect(dock).toBeVisible();
  await expect(dock.getByRole("button",{name:"Remover música dos favoritos"})).toHaveAttribute("aria-pressed","true");
  await dock.getByRole("button",{name:"Remover música dos favoritos"}).click();
  await expect(favorite).toHaveAttribute("aria-pressed","false");
  await nav(page,"Música").click();
  await expect(page.locator(".vm-library")).not.toContainText("Música de Teste");
  await nav(page,"Início").click();
  await expect(media(page)).toHaveAttribute("data-persisted","yes");
  await dock.getByRole("button",{name:"Pausar",exact:true}).click();
  await expect(media(page)).toHaveJSProperty("paused",true);
  await dock.getByRole("button",{name:"Expandir"}).click();
  await expect(dock).toHaveCount(0);
  await expect(media(page)).toHaveAttribute("data-persisted","yes");
});

test("rádio filtra sem interromper e mantém a categoria no miniplayer", async ({page}) => {
  await playRadio(page);
  const filters = page.getByRole("group", {name:"Filtrar estações"});
  const list = page.locator(".radio-station");
  await expect(list).toHaveCount(34);
  await filters.getByText("Rio Grande do Sul").click();
  await expect(list).toHaveCount(10);
  await expect(list.filter({hasText:"Rádio Grenal"})).toHaveCount(1);
  await filters.getByText("Gospel").click();
  await expect(list).toHaveCount(2);
  const player = page.getByLabel("Player de rádio");
  await expect(player).toContainText("Rádio Pampa");
  await expect(player.getByLabel("Pausar rádio")).toBeVisible();
  await page.route("https://cast.mgtradio.net/**", route => route.abort());
  await page.route("https://webradio.bsoundradio.com.br/**", route => route.abort());
  await player.getByLabel("Próxima estação").click();
  await expect(player).toContainText("MGT Gospel");
  await page.setViewportSize({width:375,height:812});
  await expect.poll(() => page.locator(".radio-layout").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({width:1280,height:720});
  await openFilmCatalog(page);
  const mini = page.getByLabel("Miniplayer de rádio");
  await mini.getByLabel("Estação anterior").click();
  await expect(mini).toContainText("Rádio Gospel Hits");
  await mini.getByLabel("Próxima estação").click();
  await expect(mini).toContainText("MGT Gospel");
});

test("card de retomada mostra progresso, ações por foco e mouse e desfaz a remoção", async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem("velyon-history", JSON.stringify(["serie-teste-2"]));
    localStorage.setItem("velyon-progress-serie-teste-2", "660");
  });
  await page.goto("/");
  const entry = page.locator(".resume-entry");
  const tools = entry.locator(".resume-tools");
  await expect(entry).toContainText("T1 · E2 · Restam 11 min");
  const bar = entry.getByRole("progressbar");
  await expect(bar).toHaveCSS("height","4px");
  expect(await bar.evaluate(el => el.firstElementChild.offsetWidth / el.offsetWidth)).toBeCloseTo(.5, 1);
  await expect(tools).toHaveCSS("opacity","0");
  await entry.locator(".resume-card").focus();
  await expect(tools).toHaveCSS("opacity","1");
  await nav(page,"Início").focus();
  await entry.hover();
  await expect(tools).toHaveCSS("opacity","1");
  await entry.getByTitle("Remover da lista").click();
  await expect(entry).toHaveCount(0);
  await page.getByRole("button",{name:"Desfazer",exact:true}).click();
  await expect(entry).toContainText("Restam 11 min");
  expect(await page.evaluate(() => localStorage.getItem("velyon-progress-serie-teste-2"))).toBe("660");
});

test("card de retomada no celular mantém os ícones dentro da capa e recomeça",async ({page})=>{
  await page.setViewportSize({width:360,height:740});
  await page.route("**/catalog.json",route=>route.fulfill({json:{version:1,items:[{...directFixtures[0],durationMinutes:undefined}]}}));
  await page.addInitScript(()=>{
    localStorage.setItem("velyon-history",JSON.stringify(["longa-teste"]));
    localStorage.setItem("velyon-progress-longa-teste","8");
  });
  await page.goto("/");
  const entry = page.locator(".resume-entry");
  await expect(entry).toContainText("Parou em 0:08");
  await expect(entry.locator(".resume-tools")).toHaveCSS("opacity","1");
  await expect(entry.getByRole("progressbar")).toHaveCount(0);
  expect(await entry.evaluate(el=>{
    const cover = el.querySelector("img").getBoundingClientRect();
    return [...el.querySelectorAll(".resume-tools button")].every(button=>{
      const rect = button.getBoundingClientRect();
      return rect.left >= cover.left && rect.right <= cover.right && rect.bottom <= cover.bottom && rect.top >= cover.top;
    });
  })).toBe(true);
  await entry.getByTitle("Recomeçar").click();
  await expect.poll(()=>media(page).evaluate(video=>video.readyState)).toBeGreaterThan(1);
  expect(await media(page).evaluate(video=>video.currentTime)).toBeLessThan(4);
});

test("desfaz remoções seguidas e encerra o aviso após seis segundos", async ({page}) => {
  await page.clock.install();
  await page.addInitScript(() => {
    localStorage.setItem("velyon-history", JSON.stringify(["longa-teste","serie-teste-2"]));
    localStorage.setItem("velyon-progress-longa-teste", "4");
    localStorage.setItem("velyon-progress-serie-teste-2", "5");
  });
  await page.goto("/");
  const cards = page.locator(".resume-entry");
  await expect(cards).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await cards.first().hover();
    await cards.first().getByTitle("Remover da lista").click();
  }
  await expect(page.getByText("2 itens removidos")).toBeVisible();
  const undo = page.getByRole("button", {name:"Desfazer",exact:true});
  await undo.click();
  await expect(cards).toHaveCount(2);
  await cards.first().hover();
  await cards.first().getByTitle("Remover da lista").click();
  await expect(undo).toBeVisible();
  await page.clock.fastForward(6100);
  await expect(undo).toHaveCount(0);
  await expect(cards).toHaveCount(1);
});


test("modo imersivo mantém acesso à navegação e permite sair",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Modo imersivo",exact:true}).click();
  await expect(page.locator("#app-sidebar")).toBeHidden();
  await page.getByLabel("Abrir menu",{exact:true}).click();
  await expect(page.locator("#app-sidebar")).toBeVisible();
  await page.getByLabel("Fechar menu",{exact:true}).click({position:{x:900,y:300}});
  await page.getByLabel("Sair do modo imersivo").click();
  await expect(page.locator("#app-sidebar")).toBeVisible();
});

test("legendas nativas começam desativadas e podem ser ativadas no player", async ({page})=>{
  await page.goto("/");
  await nav(page,"Pesquisar").click();
  await page.getByLabel("Pesquisar no catálogo").fill("Aventura de Teste");
  await card(page,"Aventura de Teste").click();
  await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
  await expect(media(page)).toBeVisible();
  await media(page).evaluate(video=>{const t=video.addTextTrack("captions","Português","pt");t.mode="showing"});
  const select=player(page).getByRole("combobox",{name:"Legendas"});
  await expect(select).toHaveValue("-1");
  await expect.poll(()=>media(page).evaluate(v=>v.textTracks[0].mode)).toBe("disabled");
  await select.selectOption("0");
  await expect.poll(()=>media(page).evaluate(v=>v.textTracks[0].mode)).toBe("showing");
});

test("Experience esconde uma série completa sem apagar posições e retoma o episódio correto após recarregar", async ({page}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("experience-fixture")) return;
    localStorage.setItem("experience-fixture", "1");
    localStorage.setItem("velyon-history", JSON.stringify(["serie-teste-2","serie-teste-1"]));
    localStorage.setItem("velyon-progress-serie-teste-1", "2");
    localStorage.setItem("velyon-progress-serie-teste-2", "4");
  });
  await page.goto("/");
  const entry=page.locator(".resume-entry");
  await expect(entry).toContainText("Segundo episódio");
  await entry.hover();
  await entry.getByTitle("Remover da lista").click();
  await expect(entry).toHaveCount(0);
  expect(await page.evaluate(()=>[localStorage.getItem("velyon-progress-serie-teste-1"),localStorage.getItem("velyon-progress-serie-teste-2")])).toEqual(["2","4"]);
  await page.reload();
  await expect(entry).toHaveCount(0);
  await openCatalog(page,"Séries");
  await card(page,"Série de Teste").click();
  await dialog(page).getByRole("button",{name:"Continuar série · T1 E2",exact:true}).click();
  await expect(player(page).locator("header")).toContainText("Segundo episódio");
  await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThanOrEqual(4);
  await page.keyboard.press("Escape");
  await nav(page,"Início").click();
  await expect(entry).toContainText("Segundo episódio");
});

test("Experience mantém velocidade escolhida ao reabrir o player", async ({page}) => {
  await page.goto("/");
  await openFilmCatalog(page);
  await card(page,"Aventura de Teste").click();
  await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
  await expect.poll(()=>media(page).evaluate(v=>v.readyState)).toBeGreaterThan(1);
  await page.getByLabel("Velocidade").selectOption("1.5");
  await expect(media(page)).toHaveJSProperty("playbackRate",1.5);
  await page.keyboard.press("Escape");
  await page.reload();
  await openFilmCatalog(page);
  await card(page,"Aventura de Teste").click();
  await dialog(page).getByRole("button",{name:/^(Assistir|Continuar)$/}).click();
  await expect.poll(()=>media(page).evaluate(v=>v.readyState)).toBeGreaterThan(1);
  await expect(page.getByLabel("Velocidade")).toHaveValue("1.5");
  await expect(media(page)).toHaveJSProperty("playbackRate",1.5);
});

test("MultiSource combines variants across playlist boundaries and keeps full player while failing over",async({page})=>{
 await page.route("https://iptv-org.github.io/iptv/countries/br.m3u",route=>route.fulfill({body:'#EXTM3U\n#EXTINF:-1 tvg-id="CanalTeste.br@HD",Canal de Teste\n'+origin+'/live.m3u8',headers:cors}));
 await page.route(brasilFull,route=>route.fulfill({body:'#EXTM3U\n#EXTINF:-1 tvg-id="CanalTeste.br@SD",Canal de Teste\n'+origin+'/alternate.m3u8',headers:cors}));
 await page.goto("/");
 await tv(page).click();
 await page.getByLabel("Lista de canais").selectOption("all");
 await page.getByRole("textbox",{name:"Buscar canal"}).fill(channel);
 await expect(page.getByRole("button",{name:"Assistir "+channel,exact:true})).toHaveCount(1);
 await page.getByRole("button",{name:"Assistir "+channel,exact:true}).click();
 await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThan(0);
 await expect(player(page).locator("header strong")).toHaveText(channel);
 await expect.poll(()=>page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem("velyon-live-source-preference-v1")||"{}")).length)).toBeGreaterThan(0);
});

test("Drive integrado usa controles Velyon e ajuste automático sem esticar", async ({page}) => {
  await page.addInitScript(() => { Element.prototype.requestFullscreen = async () => {}; });
  await page.route("**/api/drive/catalog", route => route.fulfill({json:{items:[
    {...directTitle, stream:undefined, title:"Acervo ajuste", id:"drive-fit", driveId:"fit", kind:"Filme"}
  ]}}));
  await page.route("**/api/drive/video/fit", serveMP4);
  await page.setViewportSize({width:844,height:390});
  await page.goto("/");
  await openFilmCatalog(page);
  await card(page,"Acervo ajuste").click();
  await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
  const video=media(page);
  await expect.poll(()=>video.evaluate(v=>v.currentTime)).toBeGreaterThan(0);
  await expect(video).toHaveCSS("object-fit","contain");
  await expect.poll(()=>video.evaluate(v=>new DOMMatrix(getComputedStyle(v).transform).a)).toBeGreaterThan(1);
  await expect.poll(()=>video.evaluate(v=>new DOMMatrix(getComputedStyle(v).transform).a)).toBeLessThanOrEqual(1/0.92+0.001);
  await expect.poll(()=>player(page).boundingBox()).toMatchObject({x:0,y:0,width:844,height:390});
  await page.mouse.move(320,150);
  const fit=player(page).getByRole("button",{name:"Proporção da imagem"});
  await fit.click();
  await expect(fit).toHaveText("Original");
  await expect(video).toHaveCSS("transform","none");
  await fit.click();
  await expect(video).toHaveCSS("object-fit","cover");
  await fit.click();
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>player(page).boundingBox()).toMatchObject({x:0,y:0,width:390,height:844});
  await expect(video).toHaveCSS("transform","matrix(1, 0, 0, 1, 0, 0)");
  await page.mouse.move(150,200);
  await expect(player(page).getByRole("slider",{name:"Progresso"})).toBeVisible();
  await expect(player(page).locator("video")).not.toHaveAttribute("controls","");
});

test("navegador celular mantém rotação livre ao trocar episódios do Drive e libera ao sair", async ({page}) => {
  await page.addInitScript(() => {
    const originalMatch = window.matchMedia.bind(window);
    window.matchMedia = query => query === "(pointer: coarse)" ? {...originalMatch(query),matches:true} : originalMatch(query);
    let full = null;
    Object.defineProperty(document,"fullscreenElement",{get:()=>full,configurable:true});
    Element.prototype.requestFullscreen = async function() {
      full = this;
      document.dispatchEvent(new Event("fullscreenchange"));
    };
    document.exitFullscreen = async () => {
      full = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    };
    window.rotationCalls = [];
    Object.defineProperty(screen.orientation,"lock",{value:async mode=>window.rotationCalls.push(mode),configurable:true});
    Object.defineProperty(screen.orientation,"unlock",{value:()=>window.rotationCalls.push("unlock"),configurable:true});
  });
  await page.route("**/api/drive/catalog", route=>route.fulfill({json:{items:[1,2].map(n=>({
    ...directTitle, stream:undefined, id:"drive-rotation-"+n, driveId:"rotate"+n, kind:"Série",
    title:"Rotação episódio "+n, seriesTitle:"Série rotação Drive", seriesId:"drive-rotation", season:1, episode:n
  }))}}));
  await page.route("**/api/drive/video/rotate*",serveMP4);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button",{name:"Abrir menu",exact:true}).click();
  await openCatalog(page,"Séries");
  await card(page,"Série rotação Drive").click();
  await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.rotationCalls)).toEqual(["any"]);
  await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThan(0);
  // Simulate a host that stays portrait even when the physical phone turns.
  await media(page).evaluate(v=>{v.dataset.rotationIdentity="same-media"});
  await page.evaluate(()=>window.dispatchEvent(new DeviceOrientationEvent("deviceorientation",{beta:5,gamma:80})));
  await expect(page.locator(".vod-rotated-shell")).toHaveAttribute("data-video-rotation","-90");
  await expect.poll(()=>media(page).evaluate(v=>({width:v.clientWidth,height:v.clientHeight}))).toEqual({width:844,height:390});
  await expect(media(page)).toHaveAttribute("data-rotation-identity","same-media");
  await page.evaluate(()=>window.dispatchEvent(new DeviceOrientationEvent("deviceorientation",{beta:80,gamma:0})));
  await expect(page.locator(".vod-rotated-shell")).toHaveCount(0);
  // No sensor access: a manual rotation still works and is reversible.
  await page.mouse.move(150,200);
  await player(page).getByRole("button",{name:"Girar tela",exact:true}).click();
  await expect(page.locator(".vod-rotated-shell")).toHaveAttribute("data-video-rotation","90");
  await player(page).getByRole("button",{name:"Voltar à rotação automática",exact:true}).click();
  await expect(page.locator(".vod-rotated-shell")).toHaveCount(0);
  await page.setViewportSize({width:844,height:390});
  await expect.poll(()=>player(page).boundingBox()).toMatchObject({x:0,y:0,width:844,height:390});
  await page.mouse.move(350,150);
  await player(page).getByRole("combobox",{name:"Escolher episódio"}).selectOption("drive-rotation-2");
  await expect(player(page).locator("header strong")).toHaveText("Rotação episódio 2");
  await expect.poll(()=>page.evaluate(()=>window.rotationCalls)).toEqual(["any"]);
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>player(page).boundingBox()).toMatchObject({x:0,y:0,width:390,height:844});
  await page.keyboard.press("Escape");
  await expect(player(page)).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>window.rotationCalls.at(-1))).toBe("unlock");
});

test("Drive integrado reconhece capítulos do arquivo por Range e avança nos créditos",async({page})=>{
 const meta=join(fixtureDir,"drive-cues.txt"),file=join(fixtureDir,"drive-cues.mp4");
 writeFileSync(meta,";FFMETADATA1\n"+[[0,12,"Recap"],[12,40,"Opening"],[40,160,"Episode"],[160,180,"End credits"]].map(([a,b,t])=>`[CHAPTER]\nTIMEBASE=1/1000\nSTART=${a*1000}\nEND=${b*1000}\ntitle=${t}\n`).join(""));
 execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","color=c=blue:s=64x36:r=1","-i",meta,"-map","0:v","-map_metadata","1","-map_chapters","1","-t","180","-c:v","libx264","-pix_fmt","yuv420p",file]);
 const bytes=readFileSync(file);
 const episodes=directFixtures.filter(x=>x.kind==="Série").map((e,i)=>({...e,id:"drive-cues-"+i,driveId:"cues"+i,seriesId:"drive-cues",seriesTitle:"Temporada Drive teste",stream:undefined}));
 await page.route("**/api/drive/catalog",r=>r.fulfill({json:{items:episodes}}));
 let probes=0;
 await page.route("**/api/drive/video/cues*",r=>{if(r.request().headers().range==="bytes=0-0")probes++;return serveMP4Bytes(r,bytes)});
 await page.goto("/");await openCatalog(page,"Séries");await card(page,"Temporada Drive teste").click();
 await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
 await expect.poll(()=>media(page).evaluate(v=>v.duration)).toBeGreaterThan(170);
 await expect.poll(()=>probes).toBeGreaterThan(0);
 await media(page).evaluate(v=>{v.currentTime=15});
 await player(page).getByRole("button",{name:"Pular abertura"}).click();
 await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThanOrEqual(40);
 await media(page).evaluate(v=>{v.currentTime=161});
 const prompt=player(page).getByRole("region",{name:"Próximo episódio"});
 await expect(prompt).toBeVisible();
 await prompt.getByRole("button",{name:"Assistir agora"}).click();
 await expect(player(page).locator("header strong")).toHaveText("Segundo episódio");
});

test("Drive sem capítulos tenta reconhecimento visual automaticamente, com episódio vizinho e sem Admin",async({page})=>{
 test.setTimeout(90000);
 const episodes=directFixtures.filter(x=>x.kind==="Série").map((e,i)=>({...e,id:"drive-visual-"+i,driveId:"visual"+i,seriesId:"drive-visual",seriesTitle:"Temporada visual fictícia",stream:undefined}));
 const files=episodes.map((_,i)=>{
  const file=join(fixtureDir,"visual-"+i+".mp4");
  // Deterministic distinct 16×9 patterns every four seconds; the intro and
  // ending are identical across files, while the story has independent frames.
  const width=128,height=72,raw=Buffer.alloc(width*height*260);
  for(let t=0;t<260;t++){
   const phase=t<40?1000+Math.floor(t/4):t>=220?2000+Math.floor((t-220)/4):3000+i*1000+Math.floor(t/4);
   let seed=phase;const cells=Array.from({length:144},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return 35+(seed>>>24)%186});
   for(let y=0;y<height;y++)for(let x=0;x<width;x++)raw[t*width*height+y*width+x]=cells[Math.floor(y/8)*16+Math.floor(x/8)];
  }
  const rawFile=join(fixtureDir,"visual-"+i+".gray");writeFileSync(rawFile,raw);
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","rawvideo","-pix_fmt","gray","-s","128x72","-r","1","-i",rawFile,"-c:v","libx264","-g","4","-pix_fmt","yuv420p","-movflags","+faststart",file]);
  return readFileSync(file);
 });
 await page.route("**/api/drive/catalog",r=>r.fulfill({json:{items:episodes}}));
 let rangePeers=new Set();
 await page.route("**/api/drive/video/visual*",r=>{
  const index=Number(new URL(r.request().url()).pathname.at(-1));
  if(r.request().headers().range==="bytes=0-0")rangePeers.add(index);
  return serveMP4Bytes(r,files[index]);
 });
 await page.goto("/");await openCatalog(page,"Séries");await card(page,"Temporada visual fictícia").click();
 await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
 await expect.poll(()=>media(page).evaluate(v=>v.duration)).toBeGreaterThan(250);
 await expect.poll(()=>rangePeers.size,{timeout:25000}).toBe(3);
 await media(page).evaluate(v=>{v.currentTime=15});
 await expect(player(page).getByRole("button",{name:"Pular abertura"})).toBeVisible({timeout:25000});
 await player(page).getByRole("button",{name:"Pular abertura"}).click();
 await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThanOrEqual(32);
 await media(page).evaluate(v=>{v.currentTime=237});
 await expect(player(page).getByRole("region",{name:"Próximo episódio"})).toBeVisible({timeout:10000});
});

test("fullscreen negado mantém a sessão no viewport entre episódios",async({page})=>{
 await page.addInitScript(()=>{
  window.fullscreenAttempts=0;
  Element.prototype.requestFullscreen=function(){window.fullscreenAttempts++;return Promise.reject(new DOMException("Denied","NotAllowedError"))};
 });
 await page.goto("/");await openCatalog(page,"Séries");await card(page,"Série de Teste").click();
 await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
 await expect(page.locator("[data-playback-screen=viewport] > .player-overlay")).toBeVisible();
 await expect.poll(()=>player(page).evaluate(el=>Math.abs(el.getBoundingClientRect().height-innerHeight)<2)).toBe(true);
 await expect.poll(()=>page.evaluate(()=>window.fullscreenAttempts)).toBe(1);
 await player(page).hover();
 await player(page).getByRole("button",{name:"Próximo episódio",exact:true}).click();
 await expect(player(page).locator("header strong")).toHaveText("Segundo episódio");
 await expect(page.locator("[data-playback-screen=viewport] > .player-overlay")).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.fullscreenAttempts)).toBe(1);
 await expect.poll(()=>player(page).evaluate(el=>Math.abs(el.getBoundingClientRect().height-innerHeight)<2)).toBe(true);
});

test("Drive cloud reconecta automaticamente e retoma sem desmontar a tela cheia",async({page})=>{
 await page.addInitScript(()=>{Element.prototype.requestFullscreen=()=>Promise.reject(new DOMException("Denied","NotAllowedError"))});
 const item={...directTitle,stream:undefined,title:"Recuperação fictícia Drive",id:"drive-recovery",driveId:"recovery",cloudDrive:true,kind:"Filme"};
 await page.route("**/api/drive/catalog",r=>r.fulfill({json:{items:[item]}}));
 let mediaRequests=0;
 await page.route("**/api/acervo?id=recovery",r=>{mediaRequests++;return serveMP4(r)});
 await page.goto("/");
 // Search directly: Drive titles can be beyond the first paginated film shelf.
 await nav(page,"Pesquisar").click();
 await page.getByPlaceholder("Buscar filmes, séries e canais...").fill(item.title);
 await expect(card(page,item.title)).toBeVisible();
 await card(page,item.title).click();
 await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
 await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThan(1);
 await media(page).evaluate(v=>{v.currentTime=6});
 await expect.poll(()=>media(page).evaluate(v=>v.currentTime)).toBeGreaterThanOrEqual(6);
 const requestsBefore=mediaRequests;
 const before=await media(page).evaluate(v=>{const t=v.currentTime;v.dispatchEvent(new Event("error"));return t});
 await expect(player(page).getByText("Reconectando automaticamente…")).toBeVisible();
 await expect.poll(()=>mediaRequests,{timeout:8000}).toBeGreaterThan(requestsBefore);
 await expect(media(page)).toBeVisible();
 // After a new request, position must be restored immediately, not replayed from zero.
 await expect.poll(()=>media(page).evaluate(v=>v.currentTime),{timeout:3000}).toBeGreaterThanOrEqual(before-.25);
 await expect.poll(()=>media(page).evaluate(v=>v.currentTime),{timeout:3000}).toBeGreaterThan(before+.1);
 await expect(page.locator("[data-playback-screen=viewport] > .player-overlay")).toBeVisible();
});

test("sem créditos confirmados oferece avanço manual, sem contagem prematura",async({page})=>{
  const file=join(fixtureDir,"manual-next-duration.mp4");
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","color=c=blue:s=32x18:r=1","-t","600","-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",file]);
  const bytes=readFileSync(file);
  await page.route("https://video.blender.org/velyon-manual-next.mp4",r=>serveMP4Bytes(r,bytes));
  await page.route("**/catalog.json",r=>r.fulfill({json:{version:1,items:directFixtures.map(item=>({...item,stream:"https://video.blender.org/velyon-manual-next.mp4"}))}}));
  await page.goto("/");await openCatalog(page,"Séries");await card(page,"Série de Teste").click();
  await dialog(page).getByRole("button",{name:"Assistir",exact:true}).click();
  await expect.poll(()=>media(page).evaluate(v=>v.duration)).toBeGreaterThan(590);
  await media(page).evaluate(v=>{v.currentTime=545});
  const prompt=player(page).getByRole("region",{name:"Próximo episódio"});
  await expect(prompt.getByRole("button",{name:"Assistir agora"})).toBeVisible();
  await expect(prompt.getByText(/Próximo episódio em/)).toHaveCount(0);
  await page.waitForTimeout(5500);
  await expect(player(page).locator("header strong")).toHaveText("Episódio inicial");
  await prompt.getByRole("button",{name:"Assistir agora"}).click();
  await expect(player(page).locator("header strong")).toHaveText("Segundo episódio");
  await expect.poll(()=>page.evaluate(()=>document.fullscreenElement===document.documentElement)).toBe(true);
});
