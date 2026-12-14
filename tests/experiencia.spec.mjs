import { expect, test } from "@playwright/test";

const film = { id: "shared-film", title: "Horizonte", genre: "Drama", kind: "Filme",
  license: "Teste", description: "Uma viagem", durationMinutes: 90, image: "https://example.test/art.jpg",
  sourcePage: "https://example.test/a.mp4", stream: "https://example.test/a.mp4" };
const episode = { ...film, kind: "Série", seriesId: "shared-series-show", seriesTitle: "Estação Azul",
  genre: "Dorama", season: 1, durationMinutes: 30 };
const items = [film, ...[1, 2].map(n => ({ ...episode, id: "shared-ep"+n, episode: n, title: "Capítulo "+n })),
  { ...film, id: "shared-clip", title: "Ritmo", genre: "Musical", durationMinutes: 4 }];
const menu = (page, name) => page.locator("#app-sidebar").getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.route("https://**", route => route.abort());
  await page.route("**/api/catalog-shared", route => route.fulfill({ json: { version: 1, revision: 4, items } }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
});

test("coleções agrupam episódios e preservam a lista do perfil", async ({ page }) => {
  const hero = page.getByRole("region", { name: "Destaques", exact: true });
  await hero.getByRole("button", { name: "Adicionar à minha lista" }).click();
  await expect(page.getByRole("region", { name: "Minha lista" })).toBeVisible();
  await hero.getByRole("button", { name: "Remover da minha lista" }).click();
  await expect(page.getByRole("region", { name: "Minha lista" })).toHaveCount(0);
  await menu(page, "Doramas").click();
  await expect(page.locator(".media-card").filter({ hasText: "Estação Azul" })).toHaveCount(1);
  await menu(page, "Curtas").click();
  await expect(page.locator(".media-card").filter({ hasText: "Ritmo" })).toBeVisible();
  await menu(page, "Música").click();
  await expect(page.getByRole("button", { name: /Tocar mix aleatório/ })).toBeVisible();
});

test("admin pesquisa episódios e mantém edição ao filtrar", async ({ page }) => {
  await menu(page, "Admin").click();
  await expect(page.getByLabel("Buscar na biblioteca")).toHaveCount(0);
  await page.getByLabel("Chave de administração").fill("fixture");
  await page.getByRole("button", { name: "Abrir painel" }).click();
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
  await studio.getByText("Usar automático").click();
  await studio.getByText("Salvar destaques").click();
  await expect(studio.getByText("Destaques salvos.")).toBeVisible();
  expect(data.featuredIds).toEqual([]);
  expect(data.items).toHaveLength(4);
});
