import {test,expect} from "@playwright/test";
for(const width of [1280,390])test.describe(String(width),()=>{
 test.use({hasTouch:width===390});
 test("Shorts "+width,async({page,context})=>{
  await page.setViewportSize({width,height:820});
  await context.grantPermissions(["clipboard-read","clipboard-write"]);
  const clips=["abcdefghijk","12345678901"].map((youtubeId,i)=>({id:"yt-"+youtubeId,youtubeId,title:"Vídeo "+i,author:"Canal teste",image:""}));
  let saved=false,liked=false,comments=[];
  await page.route("https://www.youtube.com/**",r=>{
    if(r.request().url().endsWith("/iframe_api"))return r.fulfill({contentType:"application/javascript",body:`window.YT={Player:class{constructor(frame,opts){this.frame=frame;this.events=opts.events;window.testPlayer=this;setTimeout(()=>this.events.onReady({target:this}),0)} destroy(){this.frame.remove()} unMute(){} setVolume(){} playVideo(){this.events.onStateChange({data:1,target:this})} pauseVideo(){this.events.onStateChange({data:2,target:this})} seekTo(){}},PlayerState:{PLAYING:1,PAUSED:2,ENDED:0}};window.onYouTubeIframeAPIReady();`});
    return r.fulfill({contentType:"text/html",body:"player"});
  });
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
  const handle=feed.locator(".vs-gesture");
  await handle.dispatchEvent("pointerdown",{pointerId:1,isPrimary:true,button:0,clientX:90,clientY:510,pointerType:"touch"});
  await handle.dispatchEvent("pointerup",{pointerId:1,isPrimary:true,button:0,clientX:90,clientY:320,pointerType:"touch"});
  await expect(feed.getByText("Vídeo 1")).toBeVisible();
  await feed.focus();
  await page.keyboard.press("ArrowUp");
  await expect(feed.getByText("Vídeo 0")).toBeVisible();
  await expect(feed.locator("iframe")).toHaveAttribute("src",/controls=0/);
  await btn("Rolagem automática").click();
  await expect(btn("Rolagem automática")).toHaveAttribute("aria-pressed","false");
  await expect.poll(()=>page.evaluate(()=>!!window.testPlayer)).toBe(true);
  await page.evaluate(()=>window.testPlayer.events.onStateChange({data:0,target:window.testPlayer}));
  await expect(feed.getByText("Vídeo 0")).toBeVisible();
  await btn("Rolagem automática").click();
  await page.evaluate(()=>window.testPlayer.events.onStateChange({data:0,target:window.testPlayer}));
  await expect(feed.getByText("Vídeo 1")).toBeVisible();
  await btn("Enviar um Short").click();
  await expect(page.getByRole("heading",{name:"Enviar Short"})).toBeVisible();
  await expect(page.locator(".vs-media")).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

});
