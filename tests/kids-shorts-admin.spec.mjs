import {test,expect} from "@playwright/test";
test("Admin gerencia canais e vídeos infantis com revisão e confirmação",async({page})=>{
  const id="UC"+"a".repeat(22),newId="UC"+"b".repeat(22);
  let channels=[{id,name:"Canal aprovado",category:"Aprender",state:"active"}],rules={abcdefghijk:"active"},revision=0;
  let clips=[{id:"yt-abcdefghijk",youtubeId:"abcdefghijk",title:"Aprender as cores",author:"Canal aprovado",channelId:id,image:"",duration:40,category:"Aprender",manual:false,eligible:true}];
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:0,items:[]}}));
  await page.route("**/api/community?shorts=1&kids=1&manage=1",r=>{
    expect(r.request().headers().authorization).toBe("Bearer "+"x".repeat(32));
    if(r.request().method()==="POST"){
      const b=r.request().postDataJSON();
      if(b.action!=="refresh"){expect(b.revision).toBe(revision);revision++}
      if(b.action==="channelMode")channels=channels.map(c=>c.id===b.id?{...c,shortsOnly:b.shortsOnly}:c);
      if(b.action==="channelState")channels=channels.map(c=>c.id===b.id?{...c,state:b.state}:c);
      if(b.action==="videoState")rules[b.id]=b.state;
      if(b.action==="addChannel"){
        expect(b.shortsOnly).toBe(true);expect(b.input).toBe("@novocanal");channels.push({id:newId,name:"Novo canal",category:b.category,state:"active"});
      }
      if(b.action==="addVideo"){expect(b.input).toContain("bbbbbbbbbbb");clips.push({id:"yt-bbbbbbbbbbb",youtubeId:"bbbbbbbbbbb",title:"Novo vídeo",author:"Novo canal",channelId:newId,image:"",duration:30,category:b.category,manual:true,eligible:true});rules.bbbbbbbbbbb="active"}
    }
    return r.fulfill({json:{revision,channels,clips:clips.map(c=>{const channelState=channels.find(ch=>ch.id===c.channelId)?.state||"active",individualState=rules[c.youtubeId];return {...c,channelState,individualState,state:channelState==="active"?individualState:channelState}}),offline:false}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Admin",{exact:true}).click();
  await page.getByLabel("Chave de administração").fill("x".repeat(32));
  await page.getByRole("button",{name:"Abrir painel"}).click();
  await page.getByRole("tab",{name:"Kids",exact:true}).click();
  await page.getByRole("tab",{name:"Shorts Kids"}).click();
  const panel=page.locator(".vks-admin"),card=panel.locator(".vks-video").filter({hasText:"Aprender as cores"});
  await expect(card.getByText("Permitido",{exact:true})).toBeVisible();
  await expect(card.getByRole("link",{name:"Conferir vídeo"})).toHaveAttribute("href","https://www.youtube.com/watch?v=abcdefghijk");
  await card.getByRole("button",{name:"Bloquear",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Confirmar"}).click();
  await expect(card.getByText("Bloqueado",{exact:true})).toBeVisible();
  await card.getByRole("button",{name:"Desbloquear",exact:true}).click();
  await expect(card.getByText("Permitido",{exact:true})).toBeVisible();
  await card.getByRole("button",{name:"Bloquear canal inteiro"}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Confirmar"}).click();
  await expect(card.getByText("Restrição aplicada pelo canal")).toBeVisible();
  await panel.getByRole("button",{name:"Canais",exact:true}).click();
  const row=panel.locator(".vks-channel").filter({hasText:"Canal aprovado"});
  await row.getByRole("button",{name:"Desbloquear"}).click();
  await expect(row.getByText("Permitido",{exact:true})).toBeVisible();
  const only=row.getByRole("checkbox",{name:"Somente Shorts de Canal aprovado"});
  await expect(only).toBeChecked();
  await only.click();await expect(only).not.toBeChecked();
  await only.click();await expect(only).toBeChecked();
  await expect(panel.getByRole("checkbox",{name:"Somente Shorts",exact:true})).toBeChecked();
  await panel.getByLabel("Link, @canal ou ID").fill("@novocanal");
  await panel.getByRole("button",{name:"Adicionar",exact:true}).click();
  await expect(panel.getByText("Novo canal",{exact:true})).toBeVisible();
  await panel.getByLabel("Tipo de conteúdo",{exact:true}).selectOption("addVideo");
  await panel.getByLabel("Link ou ID do vídeo").fill("https://youtube.com/shorts/bbbbbbbbbbb");
  await panel.getByRole("button",{name:"Adicionar",exact:true}).click();
  await expect(panel.getByText("Novo vídeo",{exact:true})).toBeVisible();
  await card.getByRole("button",{name:"Remover",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Confirmar"}).click();
  await expect(card.getByText("Removido",{exact:true})).toBeVisible();
  await panel.getByLabel("Filtrar situação").selectOption("removed");
  await expect(panel.locator(".vks-video")).toHaveCount(1);
  await card.getByRole("button",{name:"Restaurar"}).click();
  await expect(panel.locator(".vks-video")).toHaveCount(0);
});
