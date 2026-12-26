import {test,expect} from "@playwright/test";
test("busca música, minimiza e transfere o clipe para PiP",async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  const queries=[];
  await page.route("**/api/music?*",r=>{
    const q=new URL(r.request().url()).searchParams.get("q");
    if(!r.request().url().includes("fresh=1"))queries.push(q);
    return r.fulfill({json:{tracks:[{id:"abcdefghijk",title:q||"Em destaque",artist:"Banda"}]}});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  const panel=page.getByRole("region",{name:"Explorar no YouTube"});
  await expect(panel.locator(".vm-hero__title")).toBeVisible();
  await panel.getByRole("tab",{name:"Rock",exact:true}).click();
  await expect(panel.getByText("Rock músicas Brasil")).toBeVisible();
  await panel.getByRole("searchbox").fill("Cantor");
  await panel.getByRole("button",{name:"Tocar Cantor",exact:true}).click();
  expect(queries).toEqual(expect.arrayContaining(["","Rock músicas Brasil","Cantor","Pagode músicas Brasil","Gospel músicas Brasil","Funk músicas Brasil","Sertanejo músicas Brasil"]));
  await page.getByRole("button",{name:"Minimizar música"}).click();
  await page.locator("#app-sidebar").getByRole("button",{name:"Início",exact:true}).click();
  await expect(page.locator(".music-dock iframe")).toBeVisible();
  const request=page.context().waitForEvent("request",r=>r.url().includes("youtube-nocookie.com/embed/abcdefghijk") && new URL(r.url()).searchParams.has("origin"));
  await page.context().route("https://www.youtube-nocookie.com/**",r=>r.fulfill({body:"video"}));
  let release;
  const ready=new Promise(resolve=>release=resolve);
  await page.context().route("https://www.youtube.com/iframe_api",async route=>{
    await ready;
    await route.fulfill({contentType:"application/javascript",body:`
      window.YT={Player:class {
        constructor(frame,{events}){
          this.playVideo=()=>events.onStateChange({data:1,target:this});
          events.onReady({target:this});
        }
      }};
      window.onYouTubeIframeAPIReady();
    `});
  });
  await page.getByLabel("Abrir janela flutuante").click();
  const embed=await request;
  const origin=new URL(page.url()).origin;
  expect(new URL(embed.url()).searchParams.get("origin")).toBe(origin);
  expect(await embed.headerValue("referer")).toBe(origin+"/");
  await expect(page.locator(".music-dock iframe")).toBeVisible();
  release();
  await expect(page.locator(".music-dock")).toHaveCount(0);
  await page.evaluate(()=>window.documentPictureInPicture?.window?.close());
  for(const popup of page.context().pages()) if(popup!==page && !popup.isClosed()) await popup.close();
});

test("biblioteca musical salva, filtra e remove no celular",async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",r=>r.fulfill({json:{tracks:[{id:"abcdefghijk",title:"Banda - Amanhecer (Oficial)",artist:"Banda"}]}}));
  async function open(){
    await page.goto("/");
    await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  }
  await open();
  await page.setViewportSize({width:390,height:820});

  await page.locator(".vm-hero").getByText("Salvar",{exact:true}).click();
  const library=page.locator(".vm-library");
  await expect(library.getByText("Amanhecer",{exact:true})).toBeVisible();
  expect(await page.locator(".vm-music").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2);
  await page.setViewportSize({width:1280,height:800});
  await open();
  await library.getByLabel("Buscar na biblioteca").fill("Banda");

  await library.getByLabel("Remover da biblioteca").click();
  await expect(library.getByText("Amanhecer",{exact:true})).toHaveCount(0);
});

for(const hd of [true,false]) test("banner musical "+(hd?"carrega HD":"descarta placeholder e recupera capa"),async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",r=>r.fulfill({json:{tracks:[{id:"abcdefghijk",title:"Teste",artist:"Banda"}]}}));
  await page.route("**/vi/abcdefghijk/*.jpg",r=>{
    const max=r.request().url().includes("maxres");
    const [w,h]=max?(hd?[1280,720]:[120,90]):[640,480];
    return r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"/>'});
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  const img=page.locator(".vm-hero__cover img");
  await expect.poll(()=>img.evaluate(el=>el.naturalWidth)).toBe(hd?1280:640);
  await expect(img).toHaveAttribute("src",hd?/maxresdefault.jpg$/:/sddefault.jpg$/);
});

test("Música aguarda seis prateleiras antes de abrir e reutiliza o cache",async({page})=>{
  let count=0,release;
  const wait=new Promise(resolve=>{release=resolve});
  const requests=[];
  page.on("request",r=>{if(r.url().includes("/api/catalog/"))requests.push(r.url())});
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",async r=>{
    count++;
    const url=new URL(r.request().url());
    if(url.searchParams.get("q")==="Gospel músicas Brasil")await wait;
    const q=url.searchParams.get("q");
    await r.fulfill({json:{tracks:Array.from({length:q?1:50},(_,i)=>({id:(q?"g":"t")+String(i).padStart(10,"0"),title:q||"Destaque",artist:"Grupo"}))}});
  });
  await page.goto("/");
  const nav=name=>page.locator("#app-sidebar").getByRole("button",{name,exact:true}).click();
  await nav("Música");
  await expect(page.getByRole("status",{name:"Carregando Música"})).toBeVisible();
  await expect.poll(()=>count).toBe(6);
  await expect(page.locator(".vm-library")).toBeHidden();
  const sample=()=>page.locator(".vm-equalizer i").evaluateAll(nodes=>nodes.map(n=>{
    const style=getComputedStyle(n);
    return style.opacity+style.transform;
  }).join("|"));
  for(const reducedMotion of ["no-preference","reduce"]){
    await page.emulateMedia({reducedMotion});
    const first=await sample();
    expect(first).toBeTruthy();
    await expect.poll(sample,{timeout:1800}).not.toBe(first);
    await expect(page.locator(".vm-intro")).toBeVisible();
  }
  release();
  await expect(page.locator(".vm-hero__title")).toHaveText("Destaque");
  await expect(page.locator(".vm-intro")).toHaveCount(0);
  await expect(page.locator(".vm-rank")).toHaveCount(50);
  await expect(page.locator(".vm-shelf h2").first()).toContainText("Top 50 Brasil");
  for(const label of ["Sertanejo","Pagode","Funk","Gospel","Lançamentos nacionais"])
    await expect(page.getByRole("region",{name:label+" · YouTube"})).toBeVisible();
  await nav("Início");
  await nav("Música");
  await expect(page.locator(".vm-hero__title")).toBeVisible({timeout:500});
  await expect(page.locator(".vm-hero__title")).toHaveText("Destaque");
  await expect(page.locator(".vm-intro")).toHaveCount(0);
  expect(count).toBe(6);
  expect(requests).toEqual([]);
});

test("PiP oferece retomada manual se o navegador bloquear o som",async({page})=>{
  await page.route("https://www.youtube-nocookie.com/**",r=>r.fulfill({body:"video"}));
  await page.route("https://www.youtube.com/iframe_api",r=>r.fulfill({contentType:"application/javascript",body:`
    window.YT={Player:class {
      constructor(frame,{events}){
        this.unMute=()=>this.allowed=true;
        this.playVideo=()=>this.allowed ? events.onStateChange({data:1,target:this}) : events.onAutoplayBlocked({target:this});
        events.onReady({target:this});
      }
    }};
    window.onYouTubeIframeAPIReady();
  `}));
  await page.goto("/music-pip.html?v=abcdefghijk");
  const resume=page.getByRole("button",{name:/Continuar com som/});
  await resume.click();
  await expect(resume).toHaveCount(0);
});

test("Continuar ouvindo restaura o segundo salvo e retira a faixa concluída",async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",r=>r.fulfill({json:{tracks:[]}}));
  await page.addInitScript(()=>{
    const item={id:"music-abcdefghijk",youtubeId:"abcdefghijk",title:"Meu som",description:"Artista",kind:"Filme",genre:"Música",image:"/favicon.svg"};
    localStorage.setItem("velyon-music-plays",JSON.stringify([{item,time:Date.now(),plays:1}]));
    localStorage.setItem("velyon-progress-"+item.id,"83.5");
    window.YT={PlayerState:{PLAYING:1,PAUSED:2,ENDED:0},Player:class {
      constructor(frame,{events}){
        this.position=0;
        this.getVolume=()=>80;
        this.isMuted=()=>false;
        this.unMute=this.destroy=()=>{};
        this.getDuration=()=>200;
        this.getCurrentTime=()=>this.position;
        this.getPlayerState=()=>1;
        this.seekTo=t=>window.resumed=this.position=t;
        this.playVideo=()=>setTimeout(()=>events.onStateChange({data:1,target:this}),0);
        window.finishMusic=()=>events.onStateChange({data:0,target:this});
        queueMicrotask(()=>events.onReady({target:this}));
      }
    }};
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  const shelf=page.getByRole("region",{name:"Continuar ouvindo"});
  await shelf.getByRole("button",{name:"Continuar Meu som em 1:23"}).click();
  await expect.poll(()=>page.evaluate(()=>window.resumed)).toBe(83.5);
  await page.getByRole("button",{name:"Minimizar música"}).click();
  await expect(shelf).toHaveCount(0);
  await page.evaluate(()=>window.finishMusic());
  await page.getByLabel("Fechar miniplayer de música").click();
  await expect(page.getByRole("region",{name:"Tocadas recentemente"})).toContainText("Meu som");
  await expect(shelf).toHaveCount(0);
  expect(await page.evaluate(()=>localStorage.getItem("velyon-progress-music-abcdefghijk"))).toBeNull();
});

test("prateleiras mostram capas e favoritos inteiros até a última página",async({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",r=>r.fulfill({json:{tracks:Array.from({length:13},(_,i)=>({
    id:"t"+String(i).padStart(10,"0"),title:"Uma música com nome comprido "+i,artist:"Grupo"
  }))}}));
  await page.goto("/");
  await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  const shelf=page.getByRole("region",{name:"Gospel · YouTube"});
  const track=shelf.locator(".vm-shelf__track");
  await expect(track).toBeVisible();
  const layout=()=>track.evaluate(el=>{
    const {left,right}=el.getBoundingClientRect();
    const cards=[...el.querySelectorAll(".vm-card")].filter(card=>{
      const r=card.getBoundingClientRect();
      return r.right>left+1 && r.left<right-1;
    });
    const fits=cards.every(card=>[card,card.querySelector(".vm-icon-btn")].every(node=>{
      const r=node.getBoundingClientRect();
      return r.left>=left-1 && r.right<=right+1;
    }));
    return [fits,cards.length,cards.at(-1).querySelector("h3").title];
  });
  for(const [width,n] of [[1650,5],[390,2]]){
    await page.setViewportSize({width,height:860});
    await track.evaluate(el=>el.scrollLeft=0);
    await expect.poll(layout).toEqual([true,n,"Uma música com nome comprido "+(n-1)]);
    for(let i=1;i<Math.ceil(13/n);i++){
      await shelf.getByLabel("Próximo").click();
      await expect.poll(layout).toEqual([true,n,"Uma música com nome comprido "+Math.min(12,(i+1)*n-1)]);
    }
    await shelf.getByLabel("Anterior").click();
    await expect.poll(layout).toEqual([true,n,"Uma música com nome comprido "+(12-n)]);
  }
});

test("player musical mostra recarregar somente após erro de reprodução",async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  await page.route("**/api/music?*",r=>r.fulfill({json:{tracks:[{id:"abcdefghijk",title:"Teste de erro",artist:"Banda"}]}}));
  await page.addInitScript(()=>{
    window.YT={PlayerState:{PLAYING:1,PAUSED:2,ENDED:0},Player:class {
      constructor(frame,{events}){
        this.getVolume=()=>80;this.isMuted=()=>false;this.getDuration=()=>100;
        this.getCurrentTime=()=>0;this.getPlayerState=()=>1;this.unMute=this.destroy=()=>{};
        this.playVideo=()=>events.onStateChange({data:1,target:this});
        window.failMusic=()=>events.onError({data:5,target:this});
        queueMicrotask(()=>events.onReady({target:this}));
      }
    }};
  });
  await page.goto("/");
  await page.locator("#app-sidebar").getByRole("button",{name:"Música",exact:true}).click();
  await page.getByRole("button",{name:"Tocar Teste de erro",exact:true}).first().click();
  const toolbar=page.locator(".music-player-controls");
  await expect(toolbar.getByRole("button",{name:"Tela cheia",exact:true})).toHaveCount(0);
  const retry=toolbar.getByRole("button",{name:"Recarregar vídeo"});
  await expect(retry).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>typeof window.failMusic)).toBe("function");
  await page.evaluate(()=>window.failMusic());
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(retry).toHaveCount(0);
});
