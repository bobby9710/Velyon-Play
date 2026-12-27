import {test,expect} from "@playwright/test";
for(const mode of ["desktop","mobile","tv"]){
 test("Guia de TV: seleção e prévia, troca e live encerrada — "+mode,async({page})=>{
  if(mode==="mobile")await page.setViewportSize({width:390,height:844});
  if(mode==="tv")await page.addInitScript(()=>{window.tizen={}});
  await page.route("https://**",r=>r.abort());
  await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player de teste</p>"}));
  let online=true;
  await page.route("**/api/music?live=1&*",r=>r.fulfill({json:online?{state:"live",videoId:"abcdefghijk",title:"Live teste"}:{state:"offline"}}));
  await page.goto("/");
  if(mode==="mobile")await page.getByRole("button",{name:"Abrir menu"}).click();
  await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
  await page.getByLabel("Lista de canais").selectOption("youtube");
  await expect(page.locator(".lg-row")).toHaveCount(mode==="tv"?24:43);
  await expect(page.locator(".lg-mini-preview")).toHaveCount(0);
  const cnn=page.getByRole("button",{name:"Assistir CNN Brasil",exact:true});
  await cnn.scrollIntoViewIfNeeded();
  await cnn.focus();
  await expect(cnn).toBeFocused();
  await expect(page.getByRole("region",{name:"Prévia de CNN Brasil",exact:true})).toBeVisible();
  await expect(page.locator(".lg-preview iframe")).toHaveAttribute("src",/mute=0/,{timeout:10000});
  await cnn.click();
  await expect(page.locator(".lg-player iframe")).toHaveAttribute("src",/mute=0/);
  await expect(page.locator(".lg-preview iframe")).toHaveCount(0);
  await page.locator(".lg-player").getByRole("button",{name:"Voltar"}).click();
  online=false;
  await cnn.click();
  await expect(page.locator(".lg-player")).toContainText("Canal indisponível no momento.");
  await expect(page.locator(".lg-player iframe")).toHaveCount(0);
  online=true;
  await page.locator(".lg-player").getByRole("button",{name:"Tentar novamente"}).click();
  await expect(page.locator(".lg-player iframe")).toHaveAttribute("src",/abcdefghijk/);
 });
}
test("Kids: apenas canais infantis e sem gravados",async({page})=>{
 const kid="12345678-1234-1234-1234-123456789abc";
 await page.route("https://**",r=>r.abort());
 await page.route("**/api/music?live=1&*",r=>{expect(new URL(r.request().url()).searchParams.get("kids")).toBe("1");return r.fulfill({json:{state:"offline"}})});
 await page.addInitScript(id=>{localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));localStorage.setItem("velyon-active-profile",id);localStorage.setItem("velyon-kids-youtube","on");sessionStorage.setItem("velyon-profile-chosen","1")},kid);
 await page.goto("/");
 await page.getByRole("navigation",{name:"Categorias do Kids"}).getByRole("button",{name:"TV ao Vivo",exact:true}).click();
 await expect(page.getByRole("button",{name:"Assistir Bluey em Português",exact:true})).toBeVisible();
 await expect(page.locator(".lg-rows")).not.toContainText("Rick and Morty");
 await expect(page.locator(".lg-rows")).not.toContainText("CNN Brasil");
 await page.getByRole("button",{name:"Assistir Bluey em Português",exact:true}).click();
 await expect(page.locator(".lg-player")).toContainText("Canal indisponível no momento.");
});

test("Player: autoplay bloqueado oferece reprodução manual e confirma estado PLAYING",async({page})=>{
 await page.addInitScript(()=>{
  window.YT={PlayerState:{PLAYING:1,PAUSED:2,ENDED:0},Player:class {
   constructor(frame,{events}){
    this.events=events;this.frame=frame;
    setTimeout(()=>{events.onReady({target:this});events.onAutoplayBlocked({target:this})},0);
   }
   playVideo(){if(this.manual)this.events.onStateChange({target:this,data:1})}
   unMute(){this.manual=true}
   mute(){}
   destroy(){}
  }};
 });
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player de teste</p>"}));
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live teste"}}));
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByRole("button",{name:"Assistir CNN Brasil",exact:true}).click();
 await expect(page.locator(".lg-playback-status")).toContainText("A reprodução automática foi pausada");
 await page.getByRole("button",{name:"Reproduzir com som"}).click();
 await expect(page.locator(".lg-playback-status")).toHaveCount(0);
 await page.locator(".lg-player").getByRole("button",{name:"Voltar"}).click();
});

for(const mode of ["desktop","mobile","tv"]){
 test("Prévia acompanha a rolagem com áudio — "+mode,async({page})=>{
  if(mode==="mobile")await page.setViewportSize({width:390,height:844});
  if(mode==="tv")await page.addInitScript(()=>{window.tizen={}});
  await page.route("https://**",r=>r.abort());
  await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Prévia de teste</p>"}));
  await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live teste"}}));
  await page.goto("/");
  if(mode==="mobile")await page.getByRole("button",{name:"Abrir menu"}).click();
  await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
  await page.getByLabel("Lista de canais").selectOption("youtube");
  await expect(page.locator(".lg-mini-preview")).toHaveCount(0);
  const cnn=page.getByRole("button",{name:"Assistir CNN Brasil",exact:true});
  await cnn.focus();
  await expect(page.locator(".lg-preview iframe")).toHaveAttribute("src",/mute=0/);
  const initial=await page.locator(".lg-mini-preview").boundingBox();
  await expect(page.locator(".lg-stage")).toHaveCount(0);
  await page.evaluate(()=>window.scrollTo(0,document.querySelector(".lg-guide").getBoundingClientRect().top+scrollY+450));
  await expect.poll(async()=>Math.abs((await page.locator(".lg-mini-preview").boundingBox()).y-initial.y)).toBeLessThan(2);
  await expect(page.getByRole("region",{name:"Prévia de CNN Brasil",exact:true})).toBeVisible();
  await expect(page.locator(".lg-preview iframe")).toHaveCount(1);
  await page.evaluate(()=>window.scrollBy(0,300));
  await expect.poll(async()=>Math.abs((await page.locator(".lg-mini-preview").boundingBox()).y-initial.y)).toBeLessThan(2);
  expect((await page.locator(".lg-mini-preview").boundingBox()).y).toBeGreaterThanOrEqual(0);
  await expect(page.locator(".lg-preview iframe")).toHaveAttribute("src",/mute=0/);
  await page.getByRole("button",{name:"Fechar prévia do canal"}).click();
  await expect(page.locator(".lg-mini-preview")).toHaveCount(0);
 });
}

test("Prévia HLS tenta áudio e permite ativá-lo quando autoplay é bloqueado",async({page})=>{
 await page.addInitScript(()=>{
  const canPlay=HTMLMediaElement.prototype.canPlayType;
  HTMLMediaElement.prototype.canPlayType=function(type){return type==="application/vnd.apple.mpegurl"?"probably":canPlay.call(this,type)};
  const src=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,"src");
  Object.defineProperty(HTMLMediaElement.prototype,"src",{configurable:true,get:src.get,set(value){if(this.closest(".lg-preview"))this.dataset.testMediaSrc=value;else src.set.call(this,value)}});
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   if(!this.closest(".lg-preview"))return play.call(this);
   if(!this.muted&&!this.dataset.audioAttempt){this.dataset.audioAttempt="blocked";return Promise.reject(new DOMException("Autoplay","NotAllowedError"))}
   return Promise.resolve();
  };
 });
 await page.route("https://**",r=>r.abort());
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("official");
 await page.getByRole("button",{name:"Assistir TV Assembleia RS",exact:true}).focus();
 const video=page.locator(".lg-preview video");
 await expect(video).toHaveAttribute("data-audio-attempt","blocked");
 await expect.poll(()=>video.evaluate(el=>el.muted)).toBe(true);
 await page.getByRole("button",{name:"Ativar som da prévia"}).click();
 await expect.poll(()=>video.evaluate(el=>el.muted)).toBe(false);
 await expect(page.getByRole("button",{name:"Ativar som da prévia"})).toHaveCount(0);
});

test("Prévia YouTube com áudio bloqueado oferece recuperação manual",async({page})=>{
 await page.addInitScript(()=>{
  window.YT={PlayerState:{PLAYING:1,PAUSED:2,ENDED:0},Player:class{
   constructor(frame,{events}){this.events=events;this.count=0;setTimeout(()=>events.onReady({target:this}),0)}
   playVideo(){if(++this.count===1)this.events.onAutoplayBlocked({target:this});else this.events.onStateChange({target:this,data:1})}
   unMute(){}
   mute(){}
   destroy(){}
  }};
 });
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Prévia teste</p>"}));
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live teste"}}));
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByRole("button",{name:"Assistir CNN Brasil",exact:true}).focus();
 await page.getByRole("button",{name:"Ativar som da prévia"}).click();
 await expect(page.locator(".lg-preview .lg-playback-status")).toHaveCount(0);
});

test("Canal YouTube ocupa toda a tela, mantém sessão ao girar e sai do fullscreen",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player teste</p>"}));
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live teste"}}));
 // Track the browser request without allowing its window resize to interfere
 // with simulated physical portrait/landscape viewports.
 await page.addInitScript(()=>{
  window.fullscreenRequests=0;
  Element.prototype.requestFullscreen=function(){window.fullscreenRequests++;Object.defineProperty(document,"fullscreenElement",{configurable:true,value:this});return Promise.resolve()};
  document.exitFullscreen=()=>{Object.defineProperty(document,"fullscreenElement",{configurable:true,value:null});return Promise.resolve()};
 });
 await page.goto("/");
 await page.getByRole("button",{name:"Abrir menu"}).click();
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 const cnn=page.getByRole("button",{name:"Assistir CNN Brasil",exact:true});
 await cnn.focus();
 await expect(page.locator(".lg-preview iframe")).toBeVisible();
 expect(await page.evaluate(()=>window.fullscreenRequests)).toBe(0);
 await cnn.click();
 const frame=page.locator(".lg-player iframe");
 await expect(frame).toBeVisible();
 expect(await page.evaluate(()=>window.fullscreenRequests)).toBe(1);
 await frame.evaluate(el=>el.dataset.rotationTest="same");
 for(const size of [{width:390,height:844},{width:844,height:390},{width:390,height:844}]){
  await page.setViewportSize(size);
  await expect.poll(async()=>{const b=await frame.boundingBox();return [Math.round(b.width),Math.round(b.height),Math.round(b.x),Math.round(b.y)]}).toEqual([size.width,size.height,0,0]);
  await expect(frame).toHaveAttribute("data-rotation-test","same");
 }
 await page.locator(".lg-player").getByRole("button",{name:"Voltar"}).click();
 await expect(page.locator(".lg-player")).toHaveCount(0);
 expect(await page.evaluate(()=>document.fullscreenElement)).toBe(null);
});

test("Canal HLS abre em tela cheia, sem ampliar a prévia",async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.addInitScript(()=>{
  window.fullscreenRequests=0;
  Element.prototype.requestFullscreen=function(){window.fullscreenRequests++;return Promise.reject(new DOMException("Fullscreen bloqueado","NotAllowedError"))};
 });
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("official");
 const station=page.getByRole("button",{name:"Assistir TV Assembleia RS",exact:true});
 await station.focus();
 await expect(page.locator(".lg-mini-preview")).toBeVisible();
 expect(await page.evaluate(()=>window.fullscreenRequests)).toBe(0);
 await station.click();
 const overlay=page.locator(".player-overlay");
 await expect(overlay).toBeVisible();
 expect(await page.evaluate(()=>window.fullscreenRequests)).toBe(1);
 await page.setViewportSize({width:844,height:390});
 await expect.poll(async()=>{const b=await overlay.boundingBox();return [Math.round(b.width),Math.round(b.height)]}).toEqual([844,390]);
});

test("Android celular mantém uma sessão imersiva ao mudar canais e ignora gestos repetidos",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{
  window.androidBridge={};window.liveBridgeCalls=[];
  window.Capacitor={PluginHeaders:[{name:"VelyonPlayer",methods:["play","setLiveRemoteMode","setVideoDisplayMode","setLiveDisplayMode"].map(name=>({name,rtype:"promise"}))}],nativePromise:async(plugin,method,options)=>{window.liveBridgeCalls.push({method,options});return {}}};
 });
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player de teste</p>"}));
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live teste"}}));
 await page.goto("/");
 await page.getByRole("button",{name:"Abrir menu"}).click();
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("official");
 await page.getByRole("button",{name:"Assistir TV Assembleia RS",exact:true}).click();
 const shell=page.locator(".live-session-shell");
 await expect(shell).toBeVisible();
 const first=await shell.locator("header strong").textContent();
 await shell.evaluate(el=>el.dataset.persist="ok");
 await expect.poll(()=>page.evaluate(()=>window.liveBridgeCalls.filter(x=>x.method==="setLiveDisplayMode"&&x.options.enabled).length)).toBe(1);
 await page.setViewportSize({width:844,height:390});
 await expect.poll(()=>shell.boundingBox()).toMatchObject({x:0,y:0,width:844,height:390});
 await expect.poll(()=>shell.locator("header").evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(75);
 await page.evaluate(()=>{window.dispatchEvent(new CustomEvent("velyon-live-swipe",{detail:1}));window.dispatchEvent(new CustomEvent("velyon-live-swipe",{detail:1}))});
 await expect(shell.locator("header strong")).not.toHaveText(first);
 const second=await shell.locator("header strong").textContent();
 await expect(shell).toHaveAttribute("data-persist","ok");
 await page.waitForTimeout(350);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent("velyon-live-swipe",{detail:-1})));
 await expect(shell.locator("header strong")).toHaveText(first);
 expect(second).not.toBe(first);
 expect(await page.evaluate(()=>window.liveBridgeCalls.filter(x=>x.method==="play").length)).toBe(0);
 expect(await page.evaluate(()=>window.liveBridgeCalls.filter(x=>x.method==="setLiveDisplayMode").map(x=>x.options.enabled))).toEqual([true]);
 await shell.getByRole("button",{name:"Voltar",exact:true}).click();
 await expect(shell).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.liveBridgeCalls.filter(x=>x.method==="setLiveDisplayMode").map(x=>x.options.enabled))).toEqual([true,false]);
 // Mixed sources: the official Band embed and the next direct channel must
 // change inside the very same fullscreen shell.
 await page.getByLabel("Lista de canais").selectOption("curated");
 await page.getByRole("button",{name:"Assistir Band RS",exact:true}).click();
 await expect(shell.locator("header strong")).toHaveText("Band RS");
 await shell.evaluate(el=>el.dataset.persist="mixed");
 await page.waitForTimeout(350);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent("velyon-live-swipe",{detail:1})));
 await expect(shell.locator("header strong")).toHaveText("TVE RS");
 await expect(shell).toHaveAttribute("data-persist","mixed");
 expect(await page.evaluate(()=>window.liveBridgeCalls.filter(x=>x.method==="play").length)).toBe(0);
 expect(await page.evaluate(()=>window.liveBridgeCalls.filter(x=>x.method==="setLiveDisplayMode").map(x=>x.options.enabled))).toEqual([true,false,true]);
});

test("Swipe lateral no player YouTube muda exatamente um canal sem fechar a tela cheia",async({browser})=>{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player de teste</p>"}));
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live teste"}}));
 await page.addInitScript(()=>{window.fullRequests=0;Element.prototype.requestFullscreen=function(){window.fullRequests++;Object.defineProperty(document,"fullscreenElement",{configurable:true,value:this});return Promise.resolve()}});
 await page.goto("/");
 await page.getByRole("button",{name:"Abrir menu"}).click();
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByRole("button",{name:"Assistir CNN Brasil",exact:true}).click();
 const shell=page.locator(".live-session-shell");
 await expect(shell.locator("iframe")).toBeVisible();
 await shell.evaluate(el=>el.dataset.persist="ok");
 const next=await page.locator(".lg-row").evaluateAll(rows=>{const i=rows.findIndex(el=>el.getAttribute("aria-label")==="Assistir CNN Brasil");return rows[i+1]?.getAttribute("aria-label")?.replace("Assistir ","")});
 expect(next).toBeTruthy();
 const cdp=await page.context().newCDPSession(page);
 await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:365,y:420}]});
 await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:180,y:421}]});
 await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await cdp.detach();
 await expect(shell.locator("header strong")).toHaveText(next);
 await expect(shell).toHaveAttribute("data-persist","ok");
 expect(await page.evaluate(()=>window.fullRequests)).toBe(1);
 await page.close();
});

test("Smart Live: direct player is preferred, then one fallback to current YouTube live",async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Fallback de teste</p>"}));
 let attempts=0;
 await page.route("https://tvbrasilinternacional-stream.ebc.com.br/**",r=>{attempts++;return r.fulfill({status:403,headers:{"access-control-allow-origin":"*"}})});
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live atual"}}));
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByRole("button",{name:"Assistir TV Brasil Internacional",exact:true}).click();
 await expect.poll(()=>attempts).toBeGreaterThan(0);
 await expect(page.locator(".lg-player iframe")).toHaveAttribute("src",/abcdefghijk/,{timeout:20000});
 await expect(page.locator(".premium-player video")).toHaveCount(0);
});

test("Smart Live: bloqueio de autoplay tenta uma vez sem áudio e recupera áudio por gesto",async({page})=>{
 await page.addInitScript(()=>{
  window.liveAudioEvents=[];
  window.YT={PlayerState:{PLAYING:1,PAUSED:2,ENDED:0},Player:class {
   constructor(frame,{events}){this.events=events;this.silent=false;this.volume=0;this.state=-1;setTimeout(()=>events.onReady({target:this}),0)}
   playVideo(){window.liveAudioEvents.push(this.silent?"play-muted":"play-audio");if(!this.silent&&this.volume===0){this.events.onAutoplayBlocked({target:this});return}this.state=1;this.events.onStateChange({target:this,data:1})}
   mute(){this.silent=true}
   unMute(){this.silent=false}
   isMuted(){return this.silent}
   getVolume(){return this.volume}
   setVolume(n){this.volume=n}
   getPlayerState(){return this.state}
   destroy(){}
  }};
 });
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player de teste</p>"}));
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live teste"}}));
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByRole("button",{name:"Assistir CNN Brasil",exact:true}).click();
 await expect(page.locator(".lg-player .lg-playback-status")).toContainText("Transmissão iniciada sem som");
 expect(await page.evaluate(()=>window.liveAudioEvents)).toEqual(["play-audio","play-muted"]);
 await page.getByRole("button",{name:"Reproduzir com som"}).click();
 await expect(page.locator(".lg-player .lg-playback-status")).toHaveCount(0);
 expect(await page.evaluate(()=>window.liveAudioEvents)).toEqual(["play-audio","play-muted","play-audio"]);
});


test("Canais oficiais de filmes e séries estão nas categorias corretas",async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByLabel("Categoria de canal").selectOption("Filmes");
 for(const title of ["Filmelier TV Paixão","Filmelier TV Esperança","Filmelier TV Vida Real"]){
  await expect(page.getByRole("button",{name:"Assistir "+title,exact:true})).toBeVisible();
 }
 await expect(page.getByRole("button",{name:"Assistir Noverama TV",exact:true})).toHaveCount(0);
 await page.getByLabel("Categoria de canal").selectOption("Séries");
 await expect(page.getByRole("button",{name:"Assistir Noverama TV",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Assistir Filmelier TV Paixão",exact:true})).toHaveCount(0);
});


test("Pokémon TV é encontrada no filtro Animes",async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByLabel("Categoria de canal").selectOption("Animes");
 await expect(page.getByRole("button",{name:"Assistir Pokémon TV — PT-BR",exact:true})).toBeVisible();
 await expect(page.locator(".lg-row")).toHaveCount(1);
});


test("Anime com áudio japonês ativa legenda portuguesa confirmada",async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player de teste</p>"}));
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Anime",subtitleLanguage:"pt-BR"}}));
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByLabel("Categoria de canal").selectOption("Animes");
 await page.getByRole("button",{name:"Assistir Pokémon TV — PT-BR",exact:true}).click();
 const iframe=page.locator(".lg-player iframe");
 await expect(iframe).toHaveAttribute("src",/cc_load_policy=1/);
 await expect(iframe).toHaveAttribute("src",/cc_lang_pref=pt-BR/);
});

test("Falha de iniciar o YouTube permite reiniciar sem substituir live ou ignorar restrições",async({page})=>{
 await page.clock.install();
 await page.addInitScript(()=>{
  window.YT={PlayerState:{PLAYING:1,PAUSED:2,ENDED:0},Player:class{
   constructor(frame,{events}){this.events=events;setTimeout(()=>{events.onReady({target:this});events.onStateChange({target:this,data:2})},0)}
   playVideo(){} unMute(){} destroy(){} getPlayerState(){return 2} getCurrentTime(){return 0}
  }};
 });
 await page.route("https://**",r=>r.abort());
 await page.route("https://www.youtube-nocookie.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player de teste</p>"}));
 await page.route("https://www.youtube.com/embed/**",r=>r.fulfill({contentType:"text/html",body:"<p>Player de teste padrão</p>"}));
 await page.route("**/api/music?live=1&*",r=>r.fulfill({json:{state:"live",videoId:"abcdefghijk",title:"Live teste"}}));
 await page.goto("/");
 await page.getByRole("button",{name:"TV ao Vivo",exact:true}).first().click();
 await page.getByLabel("Lista de canais").selectOption("youtube");
 await page.getByRole("button",{name:"Assistir CNN Brasil",exact:true}).click();
 await expect(page.locator(".lg-player iframe")).toHaveAttribute("src",/abcdefghijk/);
 await page.clock.fastForward(13000);
 await expect(page.getByText("A transmissão foi localizada, mas o vídeo ainda não iniciou.")).toBeVisible();
 await page.getByRole("button",{name:"Player padrão do YouTube",exact:true}).click();
 await expect(page.locator(".lg-player iframe")).toHaveAttribute("src",/^https:\/\/www.youtube.com\/embed\/abcdefghijk/);
});
