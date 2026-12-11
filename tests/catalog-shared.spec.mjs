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
  await page.getByRole("button", { name: "Configurações", exact: true }).first().click();
  await page.getByText("Painel administrativo do catálogo", { exact: true }).click();
  await page.getByLabel("Chave de administração").fill(key);
  await page.getByRole("button", { name: "Abrir painel" }).click();
  await page.getByRole("combobox", { name: "Tipo", exact: true }).selectOption("Série");
  await page.getByLabel("Nome da série ou anime").fill("Série compartilhada de teste");
  await page.getByLabel("Título", { exact: true }).fill("Primeiro episódio");
  await page.getByLabel("Link do vídeo").fill("https://youtu.be/aqz-KE-bpKQ");
  await page.getByLabel("Licença ou autorização").fill("Teste");
  await page.getByLabel("Duração em minutos").fill("7");
  await page.getByRole("button", { name: "Salvar e cadastrar próximo episódio" }).click();
  await expect(page.getByText("Salvo e publicado no Velyon.")).toBeVisible();
  await expect(page.getByLabel("Número do episódio")).toHaveValue("2");
  expect(catalog.items[0].image).toBe("https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg");

  const viewer = await browser.newPage();
  try {
    await mockCatalog(viewer);
    await viewer.goto("/");
    await viewer.getByRole("button", { name: "Séries", exact: true }).first().click();
    await expect(viewer.locator(".media-card").filter({ hasText: "Série compartilhada de teste" })).toBeVisible();
  } finally { await viewer.close(); }
});
