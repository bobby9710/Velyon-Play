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

test("Admin can share and clear a source priority without passing the URL to the server",async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:1,items:[]}}));
 let snapshot={revision:0,rows:[]};
 await page.route("**/api/source-monitor?mode=live-priorities",async r=>{
  if(r.request().method()==="PUT"){
   expect(r.request().headers().authorization).toBe("Bearer fixture-admin-key-with-32-characters");
   const data=r.request().postDataJSON();
   expect(data.revision).toBe(snapshot.revision);expect(JSON.stringify(data)).not.toContain("https://");
   snapshot={revision:snapshot.revision+1,rows:data.rows};
  }
  await r.fulfill({json:snapshot});
 });
 await page.route("**/api/source-monitor",r=>r.fulfill({json:{rows:[]}}));
 await page.goto("/");
 await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
 await page.getByLabel("Chave de administração").fill("fixture-admin-key-with-32-characters");
 await page.getByRole("button",{name:"Abrir painel"}).click();
 await page.getByRole("tab",{name:"TV ao Vivo",exact:true}).click();
 await page.getByLabel("Buscar canal").fill("TVE RS");
 const row=page.getByRole("row",{name:/TVE RS/});
 await expect(row.getByRole("button",{name:"Priorizar",exact:true}).first()).toBeEnabled();
 await row.getByRole("button",{name:"Priorizar",exact:true}).last().click();
 await expect(row).toContainText("Prioridade compartilhada");
 await expect.poll(()=>snapshot.rows.length).toBe(1);
 await row.getByRole("button",{name:"Limpar compartilhada"}).click();
 await expect.poll(()=>snapshot.rows.length).toBe(0);
});
