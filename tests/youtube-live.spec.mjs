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
  await expect(page.locator(".lg-row")).toHaveCount(mode==="tv"?24:33);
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
  await expect(page.locator(".lg-player")).toContainText("Sem live ativa confirmada");
  await expect(page.locator(".lg-player iframe")).toHaveCount(0);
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
 await expect(page.locator(".lg-player")).toContainText("Sem live ativa confirmada");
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
