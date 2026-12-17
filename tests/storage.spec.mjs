import {test,expect} from "@playwright/test";
for(const relay of [false,true])test("envia vídeo para análise "+(relay?"retomando em blocos":"direto ao Drive"),async({page})=>{
  let submitted=false,started=false,received=0;
  const draft={title:"Piloto",kind:"Série",season:1,episode:2,seriesTitle:"Minha série",genre:"Drama",image:"",description:"Um teste"};
  await page.route("**/api/community",route=>{
    if(route.request().method()==="GET")return route.fulfill({json:{list:submitted?[{_id:"1",status:"Pendente",created:Date.now(),draft}]:[]}});
    expect(route.request().postDataJSON().fileName).toBe("Minha.serie.S01E02.mp4");
    return route.fulfill({json:{draft}});
  });
  await page.route("**/api/storage*",r=>{
    const req=r.request();
    if(req.method()==="GET")return r.fulfill({json:{enabled:true}});
    if(req.method()==="PUT"){
      if(req.url().includes("probe"))received=1;
      else received+=req.postDataBuffer().length;
      return r.fulfill({json:{offset:received}});
    }
    const b=req.postDataJSON();
    if(b.action==="start"){
      expect(b.authorized).toBe(true);expect(b.bytes).toBe(6);
      started=true;
      return r.fulfill({json:{id:"abc",url:"https://www.googleapis.com/upload/session"}});
    }
    if(received!==6)return r.fulfill({status:400,json:{error:"incompleto"}});
    submitted=true;
    return r.fulfill({json:{ok:true}});
  });
  await page.route("https://www.googleapis.com/upload/session",r=>{
    if(relay)return r.abort();
    expect(r.request().headers().authorization).toBeUndefined();
    received=r.request().postDataBuffer().length;
    return r.fulfill({headers:{"Access-Control-Allow-Origin":"*"},json:{ok:true}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Comunidade").click();
  await page.getByText("Enviar arquivo",{exact:true}).click();
  await page.getByLabel("Escolher vídeo").setInputFiles({name:"Minha.serie.S01E02.mp4",mimeType:"video/mp4",buffer:Buffer.from("abcdef")});
  await expect(page.getByLabel("Título do episódio")).toHaveValue("Piloto");
  await expect(page.getByText("Destino: Velyon Comunidade / Séries / Minha série / Temporada 01")).toBeVisible();
  expect(started).toBe(false);
  await page.locator(".vc-community").getByRole("checkbox").check();
  await page.getByText("Enviar para análise").click();
  await expect(page.locator(".vc-community article")).toContainText("Aguardando aprovação");
  expect(submitted).toBe(true);
});
test("Admin visualiza várias cotas e pausa uma conta",async({page})=>{
  let active=true;
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:0,items:[]}}));
  await page.route("**/api/storage",r=>{
    if(r.request().method()==="POST")active=r.request().postDataJSON().active;
    return r.fulfill({json:{configured:true,accounts:["a","b"].map(id=>({id,email:id+"@example.org",limit:15000000000,used:2000000000,active:id==="a"?active:true,online:true}))}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
  await page.getByLabel("Chave de administração").fill("x".repeat(32));
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Armazenamento"}).click();
  await expect(page.getByText(/13 GB livres/)).toHaveCount(2);
  await page.getByText("Pausar envios").first().click();
  await expect(page.getByText("Ativar envios")).toHaveCount(1);
});

test("explica a indisponibilidade e habilita o seletor depois de conectar o Drive",async({page})=>{
  let state={enabled:false,reason:"configuration"};
  await page.route("**/api/storage",r=>r.fulfill({json:state}));
  await page.route("**/api/community",r=>r.fulfill({json:{list:[]}}));
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Comunidade").click();
  await page.getByText("Enviar arquivo",{exact:true}).click();
  await expect(page.getByText(/credenciais OAuth na Vercel/)).toBeVisible();
  await expect(page.getByLabel("Escolher vídeo")).toHaveCount(0);
  state={enabled:false,reason:"no-account"};
  await page.getByText("Verificar armazenamento").click();
  await expect(page.getByText(/Nenhuma conta Google Drive ativa/)).toBeVisible();
  state={enabled:true};
  await page.getByText("Verificar armazenamento").click();
  await expect(page.getByLabel("Escolher vídeo")).toBeEnabled();
});

test("Admin confirma ou cancela a remoção de uma conta sem apagar outras",async({page})=>{
  let accounts=["a","b"].map(id=>({id,email:id+"@example.org",limit:15000000000,used:2000000000,active:true,online:true}));
  let removals=0,blocked=true;
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:0,items:[]}}));
  await page.route("**/api/storage",r=>{
    if(r.request().method()==="POST"){
      const b=r.request().postDataJSON();
      expect(b).toEqual({action:"remove",id:"a"});
      removals++;
      if(blocked)return r.fulfill({status:400,json:{error:"Há envios em andamento."}});
      accounts=accounts.filter(a=>a.id!==b.id);
      return r.fulfill({json:{ok:true}});
    }
    return r.fulfill({json:{configured:true,accounts}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
  await page.getByLabel("Chave de administração").fill("x".repeat(32));
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Armazenamento"}).click();
  const card=page.locator(".vc-community article").filter({hasText:"a@example.org"});
  await card.getByRole("button",{name:"Remover conta"}).click();
  await card.getByRole("button",{name:"Cancelar"}).click();
  expect(removals).toBe(0);
  await expect(card).toBeVisible();
  await card.getByRole("button",{name:"Remover conta"}).click();
  await card.getByRole("button",{name:"Confirmar remoção"}).click();
  await expect(page.getByText("Há envios em andamento.")).toBeVisible();
  await expect(card).toBeVisible();
  blocked=false;
  await card.getByRole("button",{name:"Confirmar remoção"}).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText("b@example.org")).toBeVisible();
  await expect(page.getByText("Conta removida. Os arquivos do Google Drive foram preservados.")).toBeVisible();
  expect(removals).toBe(2);
});

test("Admin ordena os Drives por arraste, botão e persiste a prioridade",async({page})=>{
  let ids=["a","b","c"];
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:0,items:[]}}));
  await page.route("**/api/storage",r=>{
    if(r.request().method()==="POST"){
      const b=r.request().postDataJSON();
      expect(b.action).toBe("reorder");ids=b.ids;
      return r.fulfill({json:{ok:true}});
    }
    return r.fulfill({json:{configured:true,accounts:ids.map(id=>({id,email:id+"@example.org",limit:15e9,used:2e9,active:true,online:true}))}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
  await page.getByLabel("Chave de administração").fill("x".repeat(32));
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Armazenamento"}).click();
  const cards=page.locator(".vc-drive-row");
  await expect(cards).toHaveCount(3);
  await cards.nth(2).locator(".vc-drag-handle").dragTo(cards.first());
  await expect(cards.first()).toContainText("c@example.org");
  await page.getByRole("button",{name:"Subir prioridade de b@example.org"}).click();
  await expect(cards.nth(1)).toContainText("b@example.org");
  await page.getByRole("button",{name:"Atualizar contas"}).click();
  await expect(cards.first()).toContainText("c@example.org");
  expect(ids).toEqual(["c","b","a"]);
});
