import {test,expect} from "@playwright/test";
test("Admin verifica conexões e consulta uma obra de outra fonte sem alterar catálogo",async({page})=>{
  let probes=0;
  await page.route("**/api/catalog-shared",route=>route.fulfill({json:{version:1,revision:0,items:[]}}));
  await page.route("**/api/catalog-tmdb?*",route=>{
    const q=new URL(route.request().url()).searchParams;
    if(q.get("status")){
      const probe=q.get("probe")==="1";if(probe)probes++;
      return route.fulfill({json:{providers:[{provider:"TMDB",variable:"TMDB_READ_TOKEN",state:probe?"error":"configured",message:probe?"Chave ou autorização recusada":undefined},{provider:"TheTVDB",variable:"TVDB_API_KEY",state:probe?"online":"configured"},{provider:"TVmaze",state:probe?"online":"configured"},{provider:"OMDb",variable:"OMDB_API_KEY",state:"missing"},{provider:"Fanart.tv",variable:"FANART_API_KEY",state:probe?"online":"configured"}]}});
    }
    if(q.has("id")){
      expect(q.get("provider")).toBe("TheTVDB");
      return route.fulfill({json:{provider:"TheTVDB",title:"Teste",year:"2024",description:"Sinopse de outra fonte",metadataSources:["TheTVDB","Fanart.tv"],image:"https://example.org/cover.jpg",artwork:{backdrop:"https://example.org/banner.jpg",logo:"https://example.org/logo.png"}}});
    }
    return route.fulfill({json:{matches:[{provider:"TheTVDB",id:"42",title:"Teste",year:"2024"}]}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
  await page.getByLabel("Chave de administração").fill("fixture-key-with-32-characters");
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Metadados"}).click();
  await expect(page.getByText("Chave ausente")).toBeVisible();
  await page.getByRole("button",{name:"Testar conexões"}).click();
  await expect(page.getByText("Conectado")).toHaveCount(3);
  await expect(page.getByText("Falha na consulta")).toBeVisible();
  expect(probes).toBe(1);
  await page.locator(".meta-panel").getByLabel("Título",{exact:true}).fill("Teste");
  await page.getByRole("button",{name:"Buscar",exact:true}).click();
  await page.getByRole("button",{name:/Teste · 2024/}).click();
  await expect(page.getByText("Sinopse de outra fonte")).toBeVisible();
  await expect(page.getByAltText("Banner")).toBeVisible();
  await expect(page.getByAltText("Logotipo")).toBeVisible();
  await expect(page.getByText("Catálogo compartilhado · Revisão 0")).toBeVisible();
});
