import {test,expect} from "@playwright/test";
for(const width of [1280,390])test.describe(String(width),()=>{
 test.use({hasTouch:width===390});
 test("Shorts "+width,async({page,context})=>{
  await page.setViewportSize({width,height:820});
  await context.grantPermissions(["clipboard-read","clipboard-write"]);
  const clips=["abcdefghijk","12345678901"].map((youtubeId,i)=>({id:"yt-"+youtubeId,youtubeId,title:"Vídeo "+i,author:"Canal teste",image:""}));
  let saved=false,liked=false,comments=[];
  await page.route("https://www.youtube.com/**",r=>r.fulfill({contentType:"text/html",body:"player"}));
  await page.route("**/api/community?shorts=1**",r=>{
    const req=r.request(),u=new URL(req.url());
    if(!u.searchParams.has("clip"))return r.fulfill({json:{clips,more:false,savedIds:[],extra:[]}});
    if(req.method()==="POST"){
      const b=req.postDataJSON();
      if(b.action==="liked")liked=b.value;
      if(b.action==="saved")saved=b.value;
      if(b.action==="comment")comments=[{id:"a",text:b.text,name:b.name,mine:true,created:Date.now()}];
      if(b.action==="delete")comments=[];
    }
    return r.fulfill({json:{saved,liked,likes:Number(liked),count:comments.length,comments}});
  });
  await page.goto("/",{waitUntil:"domcontentloaded"});
  await page.locator(width>600?"#app-sidebar":".mobile-bottom").getByText("Shorts",{exact:true}).click();
  const feed=page.locator(".vs-feed");
  const btn=name=>feed.getByRole("button",{name,exact:true});
  await expect(feed.locator("iframe")).toHaveCount(1);
  await btn("Curtir").click();
  await expect(btn("Curtir")).toHaveAttribute("aria-pressed","true");
  await btn("Salvar nos favoritos").click();
  await expect(btn("Salvar nos favoritos")).toHaveAttribute("aria-pressed","true");
  await btn("Comentários").click();
  await feed.getByLabel("Comentário",{exact:true}).fill("Muito legal!");
  await btn("Publicar comentário").click();
  await expect(feed.getByText("Muito legal!")).toBeVisible();
  await btn("Excluir meu comentário").click();
  await expect(feed.getByText("Muito legal!")).toHaveCount(0);
  await btn("Fechar comentários").click();
  await btn("Compartilhar").click();
  await expect(feed.getByText("Link copiado")).toBeVisible();
  await btn("Próximo").click();
  await expect(feed.locator("iframe")).toHaveCount(1);
  await expect(feed.getByText("Vídeo 1")).toBeVisible();
  await btn("Salvos").click();
  await expect(feed.getByText("Vídeo 0")).toBeVisible();
  await btn("Para você").click();
  await feed.locator(".vs-meta").dispatchEvent("touchstart",{touches:[{clientY:510,clientX:90,identifier:1}]});
  await feed.locator(".vs-meta").dispatchEvent("touchend",{changedTouches:[{clientY:320,clientX:90,identifier:1}]});
  await expect(feed.getByText("Vídeo 1")).toBeVisible();
  await btn("Enviar um Short").click();
  await expect(page.getByRole("heading",{name:"Enviar Short"})).toBeVisible();
  await expect(page.locator(".vs-media")).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

});
