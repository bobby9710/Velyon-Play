import {test,expect} from "@playwright/test";
async function nativeShortsFixture(page){
  await page.addInitScript(()=>{
    window.nativeShortsCalls=[];
    window.androidBridge={};
    window.Capacitor={PluginHeaders:[
      {name:"VelyonPlayer",methods:[{name:"setShortsGestureRegion",rtype:"promise"},{name:"setShortsFullscreen",rtype:"promise"},{name:"setShortsVolumeSync",rtype:"promise"}]},
      {name:"App",methods:[{name:"addListener",rtype:"callback"},{name:"removeListener",rtype:"promise"}]}
    ],nativePromise:(plugin,method,options)=>{window.nativeShortsCalls.push({plugin,method,options});return Promise.resolve({})},nativeCallback:()=>Promise.resolve("1")};
  });
}
async function nativeSwipe(page,step){
  await page.evaluate(step=>window.dispatchEvent(new CustomEvent("velyon-shorts-swipe",{detail:step})),step);
}
async function checkFullscreen(page,feed,native){
  const btn=name=>feed.getByRole("button",{name,exact:true});
  const initial=await feed.locator(".vs-media").boundingBox();
  const playerCount=await page.evaluate(()=>window.playerCreations);
  await btn("Tela cheia").click();
  await expect(feed).toHaveClass(/vs-fullscreen/);
  await expect(feed.locator(".vs-head")).toBeHidden();
  const expanded=await feed.locator(".vs-media").boundingBox();
  expect(expanded.height).toBeGreaterThan(initial.height);
  await expect(btn("Sair da tela cheia")).toBeVisible();
  await expect(feed.locator("iframe")).toHaveCSS("pointer-events","auto");
  expect(await page.evaluate(()=>window.playerCreations)).toBe(playerCount);
  const original=await page.evaluate(()=>window.testPlayer.videoId);
  if(await feed.evaluate(el=>el.classList.contains("vs-kids"))){
    await expect(feed.locator("button:visible")).toHaveCount(1);
    await expect(btn("Próximo")).toBeHidden();
    await expect(btn("Pausar")).toBeHidden();
    await expect(feed.locator(".vs-meta")).toBeHidden();
    await expect(btn("Rolagem automática")).toBeHidden();
    const bounds=await feed.boundingBox();
    const exit=await btn("Sair da tela cheia").boundingBox();
    expect(expanded.height).toBeGreaterThanOrEqual(bounds.height-41);
    expect(expanded.width).toBeGreaterThanOrEqual(bounds.width-1);
    if(native){
      expect(exit.y).toBeGreaterThanOrEqual(expanded.y+expanded.height-1);
      // Native Android reports actual hardware cutouts, not hidden status-bar height.
      await page.evaluate(()=>{document.documentElement.style.setProperty("--velyon-kids-cutout-top","24px");document.documentElement.style.setProperty("--velyon-kids-cutout-bottom","10px")});
      await expect.poll(async()=>Math.round((await feed.locator(".vs-media").boundingBox()).y-bounds.y)).toBe(24);
      const insetStage=await feed.locator(".vs-media").boundingBox();
      const insetExit=await btn("Sair da tela cheia").boundingBox();
      expect(insetExit.y).toBeGreaterThanOrEqual(insetStage.y+insetStage.height-1);
      expect(insetExit.y+insetExit.height).toBeLessThanOrEqual(bounds.y+bounds.height-9);
      await page.evaluate(()=>{document.documentElement.style.removeProperty("--velyon-kids-cutout-top");document.documentElement.style.removeProperty("--velyon-kids-cutout-bottom")});
    }else expect(exit.y+exit.height).toBeLessThanOrEqual(expanded.y+1);
    expect(exit.x+exit.width).toBeGreaterThan(bounds.x+bounds.width-10);
    await feed.focus();
    await page.keyboard.press("ArrowDown");
    await expect.poll(()=>page.evaluate(()=>window.testPlayer.videoId)).not.toBe(original);
    await page.keyboard.press("ArrowUp");
    await expect.poll(()=>page.evaluate(()=>window.testPlayer.videoId)).toBe(original);
  }else await expect(btn("Próximo")).toBeInViewport({ratio:1});
  if(native){
    await nativeSwipe(page,1);
    await expect.poll(()=>page.evaluate(()=>window.testPlayer.videoId)).not.toBe(original);
    const lateBefore=await page.evaluate(()=>window.lateKidsFocus||0);
    await nativeSwipe(page,-1);
    await expect.poll(()=>page.evaluate(()=>window.testPlayer.videoId)).toBe(original);
    if(await feed.evaluate(el=>el.classList.contains("vs-kids"))){
      await expect.poll(()=>page.evaluate(()=>window.lateKidsFocus||0)).toBeGreaterThan(lateBefore);
      await expect(feed).toBeFocused();
    }
    await expect(feed).toHaveClass(/vs-fullscreen/);
    await expect.poll(()=>page.evaluate(()=>window.nativeShortsCalls.some(c=>c.method==="setShortsFullscreen"&&c.options.enabled))).toBe(true);
    const isKids=await feed.evaluate(el=>el.classList.contains("vs-kids"));
    expect(await page.evaluate(()=>window.nativeShortsCalls.find(c=>c.method==="setShortsFullscreen"&&c.options.enabled)?.options.kidsEdgeToEdge)).toBe(isKids);
    await expect.poll(()=>page.evaluate(()=>window.nativeShortsCalls.filter(c=>c.method==="setShortsGestureRegion").at(-1)?.options.enabled)).toBe(true);
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent("velyon-shorts-exit")));
  }else await btn("Sair da tela cheia").click();
  await expect(feed).not.toHaveClass(/vs-fullscreen/);
  await expect(btn("Tela cheia")).toBeVisible();
  if(native)await expect.poll(()=>page.evaluate(()=>window.nativeShortsCalls.filter(c=>c.method==="setShortsFullscreen").at(-1)?.options.enabled)).toBe(false);
  await expect(btn("Próximo")).toBeVisible();
  await expect(btn("Pausar")).toBeVisible();
}
for(const width of [1280,390])test.describe(String(width),()=>{
 test.use({hasTouch:width===390});
 test("Shorts "+width,async({page})=>{
  await page.setViewportSize({width,height:820});
  if(width===390)await nativeShortsFixture(page);
  const clips=["abcdefghijk","12345678901"].map((youtubeId,i)=>({id:"yt-"+youtubeId,youtubeId,title:"Vídeo "+i,author:"Canal teste",image:""}));
  let saved=false,liked=false,comments=[];
  await page.route("https://www.youtube.com/**",r=>{
    if(r.request().url().endsWith("/iframe_api"))return r.fulfill({contentType:"application/javascript",body:`window.YT={Player:class{constructor(frame,opts){this.frame=frame;this.events=opts.events;window.testPlayer=this;window.playerCreations=(window.playerCreations||0)+1;this.videoId=new URL(frame.src).pathname.split("/").pop();this.volume=75;this.muted=new URL(frame.src).searchParams.get("mute")==="1";this.state=-1;this.playCalls=0;this.clipGeneration=0;setTimeout(()=>{this.events.onReady({target:this});this.state=1;this.events.onStateChange({data:1,target:this})},0);setTimeout(()=>{this.captionsAvailable=true},650)} loadVideoById(id){this.videoId=id;this.clipGeneration++;window.loadedShorts=(window.loadedShorts||[]).concat(id);this.state=1;this.events.onStateChange({data:1,target:this});setTimeout(()=>{this.captionsAvailable=true},650)} destroy(){this.frame.remove()} unMute(){this.muted=false} mute(){this.muted=true} isMuted(){return this.muted} getVolume(){return this.volume} getPlayerState(){return this.state} setVolume(v){this.volume=v} playVideo(){this.playCalls++;this.state=1;this.events.onStateChange({data:1,target:this})} pauseVideo(){this.state=2;this.events.onStateChange({data:2,target:this})} seekTo(){}},PlayerState:{PLAYING:1,PAUSED:2,ENDED:0}};window.onYouTubeIframeAPIReady();`});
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
  if(width===390){
    await expect(page.locator(".mobile-bottom .mobile-shorts-emblem")).toBeVisible();
    await expect(page.locator(".mobile-bottom .mobile-shorts")).toHaveAttribute("aria-current","page");
  }
  const btn=name=>feed.getByRole("button",{name,exact:true});
  await expect(feed.locator("iframe")).toHaveCount(1);
  await expect(btn("Pausar")).toBeVisible();
  await checkFullscreen(page,feed,width===390);
  if(width===390){
    await nativeSwipe(page,1);await expect(feed.getByText("Vídeo 1")).toBeVisible();
    await nativeSwipe(page,-1);await expect(feed.getByText("Vídeo 0")).toBeVisible();
  }
  const media=await feed.locator(".vs-media").boundingBox();
  expect(media.width/media.height).toBeCloseTo(9/16,2);
  await expect(feed.locator(".vs-media button")).toHaveCount(0);
  await btn("Curtir").click();
  await expect(btn("Curtir")).toHaveAttribute("aria-pressed","true");
  await btn("Salvar nos favoritos").click();
  await expect(btn("Salvar nos favoritos")).toHaveAttribute("aria-pressed","true");
  await expect(btn("Comentários")).toHaveCount(0);
  await expect(btn("Compartilhar")).toHaveCount(0);
  await expect(btn("Silenciar")).toHaveCount(0);
  await expect(feed.locator(".vs-gesture")).toHaveCount(0);
  await expect(feed.locator(".vs-actions button")).toHaveCount(6);
  if(width===390){
    await expect.poll(()=>page.evaluate(()=>window.nativeShortsCalls.filter(c=>c.method==="setShortsVolumeSync").at(-1)?.options.enabled)).toBe(true);
    const bar=await feed.locator(".vs-adult-actions").boundingBox();
    const bottom=await page.locator(".mobile-bottom").boundingBox();
    expect(bar.y+bar.height).toBeLessThanOrEqual(bottom.y+1);
    for(const value of [40,0,80]){
      await page.evaluate(value=>window.dispatchEvent(new CustomEvent("velyon-shorts-volume",{detail:value})),value);
      await expect.poll(()=>page.evaluate(()=>window.testPlayer.volume)).toBe(value);
    }
  }
  const initialPlayer=await page.evaluate(()=>window.playerCreations);
  await btn("Próximo").click();
  await expect(feed.locator("iframe")).toHaveCount(1);
  await expect.poll(()=>page.evaluate(()=>window.testPlayer.videoId)).toBe("12345678901");
  expect(await page.evaluate(()=>window.playerCreations)).toBe(initialPlayer);
  if(width===390)expect(await page.evaluate(()=>window.testPlayer.volume)).toBe(80);
  await expect(feed.getByText("Vídeo 1")).toBeVisible();
  await btn("Salvos").click();
  await expect(feed.getByText("Vídeo 0")).toBeVisible();
  await btn("Para você").click();
  const handle=feed.locator(".vs-meta");
  await handle.dispatchEvent("pointerdown",{pointerId:1,isPrimary:true,button:0,clientX:90,clientY:510,pointerType:"touch"});
  await handle.dispatchEvent("pointerup",{pointerId:1,isPrimary:true,button:0,clientX:90,clientY:320,pointerType:"touch"});
  await expect(feed.getByText("Vídeo 1")).toBeVisible();
  await feed.focus();
  await page.keyboard.press("ArrowUp");
  await expect(feed.getByText("Vídeo 0")).toBeVisible();
  await expect(feed.locator("iframe")).toHaveAttribute("src",/controls=0/);
  await expect(feed.locator("iframe")).toHaveAttribute("src",/disablekb=1&fs=0/);
  await expect(feed.locator("iframe")).not.toHaveAttribute("src",/cc_load_policy/);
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
  if(width===390)await expect.poll(()=>page.evaluate(()=>window.nativeShortsCalls.filter(c=>c.method==="setShortsVolumeSync").at(-1)?.options.enabled)).toBe(false);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

});

for(const width of [1280,390])test.describe("Kids "+width,()=>{
 test.use({hasTouch:width===390});
 test("Kids Shorts separados, sem interações públicas "+width,async({page})=>{
  await page.setViewportSize({width,height:820});
  if(width===390)await nativeShortsFixture(page);
  const kidId="12345678-1234-1234-1234-123456789abc";
  await page.addInitScript(id=>{
    localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));
    localStorage.setItem("velyon-active-profile",id);
    localStorage.setItem("velyon-kids-youtube","on");
    sessionStorage.setItem("velyon-profile-chosen","1");
  },kidId);
  const clips=["abcdefghijk","12345678901","bbbbbbbbbbb","ccccccccccc"].map((youtubeId,i)=>({id:"yt-"+youtubeId,youtubeId,title:["Brincadeira com Maria Clara e JP","Adivinhe a música","Aprender as cores","Encontre a cor"][i],category:["Diversão","Desafios","Aprender","Desafios"][i],author:"Canal infantil",ages:[0],image:""}));
  clips.unshift({...clips[0],id:"yt-zzzzzzzzzzz",youtubeId:"zzzzzzzzzzz",title:"Somente maiores",ages:[3]});
  const calls=[];
  await page.route("**/api/community?shorts=1**",r=>{
    calls.push(r.request().url());
    expect(r.request().method()).toBe("GET");
    expect(new URL(r.request().url()).searchParams.get("kids")).toBe("1");
    expect(new URL(r.request().url()).searchParams.has("profile")).toBe(false);
    return r.fulfill({json:{clips,more:false,savedIds:[],extra:[]}});
  });
  await page.route("https://www.youtube-nocookie.com/**",r=>r.fulfill({contentType:"text/html",body:"player"}));
  await page.route("https://www.youtube.com/**",r=>r.fulfill({contentType:"application/javascript",body:`window.YT={Player:class{constructor(frame,opts){this.frame=frame;this.events=opts.events;window.testPlayer=this;window.playerCreations=(window.playerCreations||0)+1;this.videoId=new URL(frame.src).pathname.split("/").pop();this.volume=75;this.muted=new URL(frame.src).searchParams.get("mute")==="1";this.state=-1;this.playCalls=0;this.clipGeneration=0;setTimeout(()=>{this.events.onReady({target:this});this.state=1;this.startPlayback()},0);setTimeout(()=>{this.captionsAvailable=true},650)} loadVideoById(id){this.videoId=id;this.clipGeneration++;window.loadedShorts=(window.loadedShorts||[]).concat(id);this.state=1;this.startPlayback();setTimeout(()=>{this.captionsAvailable=true},650)} startPlayback(){if(${width===390}){const generation=this.clipGeneration;this.events.onStateChange({data:1,target:this});setTimeout(()=>{if(generation===this.clipGeneration&&this.frame.isConnected){this.frame.focus();window.lateKidsFocus=(window.lateKidsFocus||0)+1}},45)}else{this.frame.focus();this.events.onStateChange({data:1,target:this})}} destroy(){this.frame.remove()} getOptions(){return this.captionsAvailable?["${width===390?"cc":"captions"}"]:[]} unloadModule(m){window.captionEvents=(window.captionEvents||[]).concat({generation:this.clipGeneration,videoId:this.videoId,module:m});window.attemptedCaptionModules=(window.attemptedCaptionModules||[]).concat(m);if(m!=="${width===390?"cc":"captions"}")throw Error("Unsupported module");if(this.captionsAvailable){window.captionsOff=m;window.captionCalls=(window.captionCalls||0)+1;this.captionsAvailable=false;this.events.onApiChange({target:this})}} unMute(){this.muted=false} mute(){this.muted=true} isMuted(){return this.muted} getVolume(){return this.volume} getPlayerState(){return this.state} setVolume(v){this.volume=v} playVideo(){this.playCalls++;this.state=1;this.events.onStateChange({data:1,target:this})} pauseVideo(){this.state=2;this.events.onStateChange({data:2,target:this})} seekTo(){}},PlayerState:{PLAYING:1,PAUSED:2,ENDED:0}};window.onYouTubeIframeAPIReady();`}));
  await page.goto("/");
  const nav=page.locator(width>600?"#app-sidebar":".mobile-bottom");
  await nav.getByText("Shorts",{exact:true}).click();
  const feed=page.locator(".vs-kids");
  const btn=name=>feed.getByRole("button",{name,exact:true});
  await expect(feed.locator(".vs-topics button")).toHaveCount(14);
  await expect(btn("Começar a assistir")).toHaveCount(0);
  await expect(feed.getByRole("heading",{name:"Shorts Kids"})).toBeVisible();
  await expect(feed.locator(".vs-actions button")).toHaveCount(5);
  await expect(btn("Pausar")).toBeVisible();
  if(width===390)await expect.poll(()=>page.evaluate(()=>window.lateKidsFocus||0)).toBeGreaterThan(0);
  await expect(feed).toBeFocused();
  // A repeated PLAYING notification must not take focus away from the user.
  await page.evaluate(()=>{const p=window.testPlayer;p.frame.focus();p.events.onStateChange({data:1,target:p})});
  await expect(feed.locator("iframe")).toBeFocused();
  await btn("Pausar").click();
  await btn("Reproduzir").click();
  await expect(btn("Pausar")).toBeVisible();
  await checkFullscreen(page,feed,width===390);
  if(width===390){
    await nativeSwipe(page,1);
    await expect(feed.getByText("Adivinhe a música",{exact:true})).toBeVisible();
    await nativeSwipe(page,-1);
    await expect(feed.getByText("Brincadeira com Maria Clara e JP",{exact:true})).toBeVisible();
  }
  const stage=await feed.locator(".vs-media").boundingBox();
  const bar=await feed.locator(".vs-actions").boundingBox();
  const head=await feed.locator(".vs-head").boundingBox();
  expect(stage.y).toBeGreaterThanOrEqual(head.y+head.height-1);
  expect(bar.y+bar.height).toBeLessThanOrEqual(820);
  if(width===390){
    expect(bar.y).toBeGreaterThan(stage.y+stage.height);
    await expect(btn("Sair do Kids")).toBeVisible();
  }else expect(bar.x).toBeGreaterThan(stage.x+stage.width);
  await expect(btn("Rolagem automática")).toBeInViewport({ratio:1});
  await expect(feed.locator("iframe")).toHaveAttribute("src",/mute=0/);
  await expect(btn("Silenciar")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.testPlayer?.videoId)).toBe("abcdefghijk");
  await expect(feed.locator("iframe")).toHaveAttribute("src",/youtube-nocookie\.com.*controls=0/);
  await expect(feed.locator("iframe")).toHaveAttribute("src",/disablekb=1&fs=0/);
  await expect(feed.locator("iframe")).not.toHaveAttribute("src",/cc_load_policy/);
  await expect(feed.locator("iframe")).toHaveCSS("pointer-events","auto");
  await expect(feed.locator("iframe")).not.toHaveAttribute("src",/cc_lang_pref/);
  await expect(feed.locator("iframe")).toHaveAttribute("sandbox","allow-scripts allow-same-origin allow-presentation");
  await expect.poll(()=>page.evaluate(()=>window.captionsOff)).toBe(width===390?"cc":"captions");
  expect((await page.evaluate(()=>window.attemptedCaptionModules)).every(m=>m===(width===390?"cc":"captions"))).toBe(true);
  await expect.poll(()=>page.evaluate(()=>window.captionEvents?.filter(e=>e.generation===window.testPlayer.clipGeneration).length||0)).toBe(1);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(()=>window.captionEvents.filter(e=>e.generation===window.testPlayer.clipGeneration).length)).toBe(1);
  await expect.poll(()=>page.evaluate(()=>window.testPlayer.volume)).toBe(75);
  if(width===390){
    expect(await page.evaluate(()=>window.nativeShortsCalls.some(c=>c.method==="setShortsVolumeSync"&&c.options.enabled))).toBe(false);
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent("velyon-shorts-volume",{detail:40})));
    expect(await page.evaluate(()=>window.testPlayer.volume)).toBe(75);
  }
  const media=await feed.locator(".vs-media").boundingBox();
  expect(media.width/media.height).toBeCloseTo(9/16,2);
  await expect(feed.locator(".vs-media button")).toHaveCount(0);
  expect(await page.evaluate(()=>window.testPlayer.playCalls)).toBe(1);
  // An obsolete blocked event must not mute or restart a clip that begins playing normally.
  const beforeBlocked=await page.evaluate(()=>window.testPlayer.playCalls);
  await page.evaluate(()=>{const p=window.testPlayer;p.state=3;p.events.onAutoplayBlocked({target:p});p.state=1;p.events.onStateChange({data:1,target:p})});
  await page.waitForTimeout(400);
  expect(await page.evaluate(()=>window.testPlayer.playCalls)).toBe(beforeBlocked);
  await expect(btn("Silenciar")).toBeVisible();
  // Simulate browser blocking audible autoplay, then recover using the real sound control.
  await page.evaluate(()=>{window.testPlayer.state=-1;window.testPlayer.events.onAutoplayBlocked({target:window.testPlayer})});
  await expect(btn("Ativar som")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.testPlayer.volume)).toBe(0);
  const playCalls=await page.evaluate(()=>window.testPlayer.playCalls);
  await btn("Ativar som").click();
  expect(await page.evaluate(()=>window.testPlayer.playCalls)).toBe(playCalls);
  await expect(btn("Silenciar")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.testPlayer.volume)).toBe(75);
  await expect(btn("Comentários")).toHaveCount(0);
  await expect(btn("Compartilhar")).toHaveCount(0);
  await expect(btn("Enviar um Short")).toHaveCount(0);
  await expect(btn("Comunidade")).toHaveCount(0);
  await expect(btn("Rolagem automática")).toHaveAttribute("aria-pressed","false");
  const initialPlayer=await page.evaluate(()=>window.playerCreations);
  const lateBefore=await page.evaluate(()=>window.lateKidsFocus||0);
  await btn("Desafios educativos").click();
  await expect.poll(()=>page.evaluate(()=>window.testPlayer.videoId)).toBe("12345678901");
  if(width===390)await expect.poll(()=>page.evaluate(()=>window.lateKidsFocus||0)).toBeGreaterThan(lateBefore);
  await expect(feed).toBeFocused();
  expect(await page.evaluate(()=>window.playerCreations)).toBe(initialPlayer);
  await expect(feed.getByText("Adivinhe a música",{exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.captionCalls)).toBeGreaterThanOrEqual(2);
  await btn("Salvar nos favoritos").click();
  await btn("Salvos").click();
  await expect(feed.getByText("Adivinhe a música",{exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.testPlayer?.videoId)).toBe("12345678901");
  await page.evaluate(()=>window.testPlayer.events.onStateChange({data:0,target:window.testPlayer}));
  await expect(btn("Assistir novamente")).toBeVisible();
  await expect(feed.locator(".vs-media button")).toHaveCount(0);
  await expect(feed.locator("iframe")).toHaveCount(0);
  expect(calls).toHaveLength(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.reload();
  await nav.getByText("Shorts",{exact:true}).click();
  await expect(feed.locator("iframe")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.testPlayer?.videoId)).not.toBe("abcdefghijk");
  const firstAfterReload=await page.evaluate(()=>window.testPlayer?.videoId);
  await btn("Desafios educativos").click();
  await expect.poll(()=>page.evaluate(()=>window.testPlayer?.videoId)).not.toBe(firstAfterReload);
  expect(calls).toHaveLength(2);
});

});

test("Kids respeita bloqueio de YouTube pelo responsável",async({page})=>{
  await page.addInitScript(()=>{
    const id="12345678-1234-1234-1234-123456789abc";
    localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));
    localStorage.setItem("velyon-active-profile",id);
    localStorage.setItem("velyon-kids-youtube","off");
  });
  let calls=0;
  await page.route("**/api/community?shorts=1**",r=>{calls++;return r.fulfill({json:{clips:[]}})});
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Shorts",{exact:true}).click();
  await expect(page.getByText(/Peça ao responsável para permitir/)).toBeVisible();
  expect(calls).toBe(0);
  await expect(page.locator(".vs-feed iframe")).toHaveCount(0);
});

test("Kids retira vídeo bloqueado durante a sessão",async({page})=>{
  await page.clock.install();
  await page.addInitScript(()=>{
    const id="12345678-1234-1234-1234-123456789abc";
    localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));
    localStorage.setItem("velyon-active-profile",id);localStorage.setItem("velyon-kids-youtube","on");
    sessionStorage.setItem("velyon-profile-chosen","1");
  });
  let blocked=false,calls=0;
  const clips=["abcdefghijk","bbbbbbbbbbb"].map((youtubeId,i)=>({id:"yt-"+youtubeId,youtubeId,title:"Vídeo infantil "+i,author:"Canal",ages:[0],image:"",category:"Aprender"}));
  await page.route("**/api/community?shorts=1**",r=>{calls++;return r.fulfill({json:{clips:blocked?clips.slice(1):clips,more:false}})});
  await page.route("https://www.youtube-nocookie.com/**",r=>r.fulfill({contentType:"text/html",body:"player"}));
  await page.route("https://www.youtube.com/**",r=>r.fulfill({contentType:"application/javascript",body:`window.YT={Player:class{constructor(frame,opts){this.frame=frame;this.events=opts.events;setTimeout(()=>{this.events.onReady({target:this});this.events.onStateChange({data:1,target:this})},0)} loadVideoById(id){window.currentVideo=id;this.events.onStateChange({data:1,target:this})} destroy(){this.frame.remove()}},PlayerState:{PLAYING:1}};window.onYouTubeIframeAPIReady();`}));
  await page.goto("/");
  await page.locator("#app-sidebar").getByText("Shorts",{exact:true}).click();
  await expect(page.getByText("Vídeo infantil 0",{exact:true})).toBeVisible();
  blocked=true;
  await page.clock.fastForward(31000);
  await expect(page.getByText("Vídeo infantil 1",{exact:true})).toBeVisible();
  await expect(page.getByText("Vídeo infantil 0",{exact:true})).toHaveCount(0);
  expect(calls).toBeGreaterThanOrEqual(2);
});

test("Responsável configura a faixa de Shorts Kids com cartões",async({page})=>{
  const id="12345678-1234-1234-1234-123456789abc";
  await page.addInitScript(id=>{
    localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));
    sessionStorage.setItem("velyon-profile-chosen","1");
  },id);
  const settings=async()=>{
    await page.goto("/");
    await page.locator("#app-sidebar").getByText("Configurações",{exact:true}).click();
    await page.locator(".settings-nav").getByText("Velyon Kids").click();
    return page.getByRole("group",{name:"Faixa etária do Shorts Kids"});
  };
  const picker=await settings();
  await expect(picker.getByRole("button",{name:/3–4 anos/})).toHaveAttribute("aria-pressed","true");
  await picker.getByRole("button",{name:/9–10 anos/}).click();
  await expect((await settings()).getByRole("button",{name:/9–10 anos/})).toHaveAttribute("aria-pressed","true");
});
