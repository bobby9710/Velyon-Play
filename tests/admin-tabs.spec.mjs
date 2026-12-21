import { test, expect } from "@playwright/test";

test("Admin displays every primary tab in responsive rows without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1916, height: 997 });
  await page.route("https://**", route => route.abort());
  await page.route("**/api/catalog-shared", route => route.fulfill({ json: { version: 1, revision: 1, items: [] } }));
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Admin", { exact: true }).click();
  await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
  await page.getByRole("button", { name: "Abrir painel" }).click();

  const navigation = page.getByRole("tablist", { name: "Painel", exact: true });
  const tabs = navigation.getByRole("tab");
  await expect(tabs).toHaveCount(13);
  async function layout() {
    return navigation.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const buttons = [...el.querySelectorAll('[role="tab"]')].map(button => button.getBoundingClientRect());
      return {
        rows: new Set(buttons.map(button => Math.round(button.top))).size,
        fits: buttons.every(button => button.left >= rect.left - 1 && button.right <= rect.right + 1),
        noOverflow: el.scrollWidth <= el.clientWidth + 1,
      };
    });
  }
  await expect.poll(layout).toEqual({ rows: 2, fits: true, noOverflow: true });
  await expect(navigation.getByRole("tab", { name: "TV ao Vivo", exact: true })).toBeVisible();
  await navigation.getByRole("tab", { name: "Kids", exact: true }).click();
  await expect(page.getByRole("region", { name: "Administração Kids" })).toBeVisible();
  await navigation.getByRole("tab", { name: "Visão geral", exact: true }).click();

  await page.setViewportSize({ width: 393, height: 852 });
  await expect.poll(async () => (await layout()).fits && (await layout()).noOverflow).toBe(true);
  expect((await layout()).rows).toBeGreaterThan(2);
  await navigation.getByRole("tab", { name: "Kids", exact: true }).click();
  await expect(page.getByRole("region", { name: "Administração Kids" })).toBeVisible();
  await expect(navigation.getByRole("tab", { name: "Kids", exact: true })).toHaveAttribute("aria-selected", "true");
});
