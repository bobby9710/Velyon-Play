import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const origin = "https://media.velyon.test";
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
const dialog = page => page.getByRole("dialog");
const player = page => page.locator(".player-overlay");
const media = page => player(page).locator("video");
const cors = { "access-control-allow-origin": "*" };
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
  await page.route("https://iptv-org.github.io/iptv/countries/br.m3u", route =>
    route.fulfill({ body: m3u, contentType: "audio/x-mpegurl", headers: cors }));
  await page.route("https://video.blender.org/**", route => route.request().resourceType() === "media" ?
    serveMP4(route) : route.abort());
  await page.route(origin + "/**", route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (name === "live.m3u8") return route.fulfill({ status: 404, headers: cors });
    return route.fulfill({ path: join(fixtureDir, name), headers: cors,
      contentType: name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t" });
  });
});

test("busca sem acento, favoritos persistentes e retorno de foco", async ({ page }) => {
  await page.goto("/");
  await nav(page, "Pesquisar").click();
  await page.getByPlaceholder("Buscar filmes, séries e canais...").fill("ficcao cientifica");
  await expect(card(page, "Charge")).toBeVisible();
  await card(page, "Charge").click();
  await dialog(page).getByRole("button", { name: "Favoritar", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, "Charge")).toBeFocused();
  await page.reload();
  await nav(page, "Favoritos").click();
  await expect(card(page, "Charge")).toBeVisible();
});

test("reproduz MP4, salva progresso e avança para o próximo episódio", async ({ page }) => {
  await page.goto("/");
  await nav(page, "Séries").click();
  await card(page, "Caminandes").click();
  await dialog(page).getByRole("button", { name: "Assistir", exact: true }).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await media(page).evaluate(video => { video.currentTime = 3; });
  await expect.poll(() => page.evaluate(() => Number(localStorage.getItem("velyon-progress-caminandes-2")))).toBeGreaterThan(2);
  await page.keyboard.press("Escape");
  await card(page, "Caminandes").click();
  await dialog(page).getByRole("button", { name: "Continuar", exact: true }).click();
  await expect.poll(() => media(page).evaluate(video => video.currentTime)).toBeGreaterThan(2);
  await media(page).evaluate(video => { video.currentTime = video.duration - 0.15; });
  await expect(player(page).locator("header strong")).toHaveText("Caminandes: Llamigos");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("velyon-progress-caminandes-2"))).toBe(null);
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
  await nav(page, "Filmes").click();
  await card(page, "Spring").click();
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
  await expect(card(page, "Caminandes")).toBeVisible();
});
