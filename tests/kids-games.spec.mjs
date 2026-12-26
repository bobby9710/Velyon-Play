import {test,expect} from "@playwright/test";
test.use({hasTouch:true});
test.setTimeout(60000);
const id="12345678-1234-1234-1234-123456789abc";
async function setup(page,width,age=0,kids=true,tv=false){
  await page.setViewportSize({width,height:820});
  await page.route("https://**/*",r=>r.abort());
  await page.addInitScript(({id,age,kids})=>{
    localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));
    if(kids)localStorage.setItem("velyon-active-profile",id);
    localStorage.setItem("kids-shorts-age:"+id,String(age));
    sessionStorage.setItem("velyon-profile-chosen","1");
    Math.random=()=>.42;
    window.spoken=[];
    window.narrationPlayback=[];
    const realPlay=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(...args){
      if(this.src.startsWith("data:audio/mpeg;base64,"))this.addEventListener("playing",()=>window.narrationPlayback.push(this.src),{once:true});
      return realPlay.apply(this,args);
    };
    Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class {constructor(text){this.text=text}}});
    Object.defineProperty(window,"speechSynthesis",{value:{getVoices:()=>[{lang:"pt-BR",localService:true}],cancel:()=>{},speak:u=>window.spoken.push(u.text),addEventListener:()=>{},removeEventListener:()=>{}}});
  },{id,age,kids});
  await page.goto(tv?"/?tv=1":"/",{waitUntil:"domcontentloaded"});
}
async function openGames(page,width){
  await page.locator(width<=600?".mobile-bottom":"#app-sidebar").getByText("Jogos",{exact:true}).click();
  await expect(page.locator(".kg-card")).toHaveCount(10);
}
for(const width of [390,1280])test("games grid, quiz, persistence, navigation "+width,async({page})=>{
  await setup(page,width);
  await openGames(page,width);
  await expect(page.locator(".kg-age")).toHaveText("3–4 anos");
  await expect(page.locator(".kg-card .kg-art").first()).toHaveCSS("background-image",/kids-games-.*webp/);
  expect(await page.locator(".kg-page").evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBe(true);
  await page.getByRole("button",{name:/Mundo das Letras/}).click();
  for(let i=0;i<5;i++){
    const prompt=await page.locator(".kg-prompt h2").textContent();
    const answer=prompt.trim().slice(-1);
    if(i===0){
      await page.locator(".kg-choice").filter({hasNotText:answer}).first().click();
      await expect(page.locator(".kg-feedback")).toContainText("Quase");
      await page.getByRole("button",{name:"Ouvir pergunta"}).click();
      await expect.poll(()=>page.evaluate(()=>window.narrationPlayback.length)).toBeGreaterThan(0);
    }
    await page.locator(".kg-choice").getByText(answer,{exact:true}).click();
    await page.getByRole("button",{name:i===4?"Concluir":"Próximo",exact:true}).click();
  }
  await expect(page.getByText("Parabéns!",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Escolher outro jogo"}).click();
  await expect(page.locator(".kg-card").filter({hasText:"Mundo das Letras"})).toContainText("Jogar");
  expect(await page.evaluate(id=>JSON.parse(localStorage.getItem("velyon-profile:"+id+":velyon-kids-games-progress")),id)).toEqual({"0:letters":2});
  await page.reload();await openGames(page,width);
  await expect(page.getByLabel("2 de 3 estrelas")).toHaveCount(1);
});
test("repeat, puzzle, memory, and music are playable",async({page})=>{
  await setup(page,390);await openGames(page,390);
  await page.getByRole("button",{name:/Ouça e Repita/}).click();
  await page.getByRole("button",{name:"Ouvir",exact:true}).click();
  for(let i=0;i<5;i++)await page.getByRole("button",{name:/Já repeti/}).click();
  await expect(page.getByText("Parabéns!",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Escolher outro jogo"}).click();
  await page.getByRole("button",{name:/Quebra-Cabeças/}).click();
  for(let i=0;i<4;i++){
    const selected=page.locator(".kg-puzzle button").nth(i);
    const label=await selected.getAttribute("aria-label");
    if(!label.startsWith("Peça "+(i+1)+",")){
      await selected.click();await page.getByRole("button",{name:new RegExp("^Peça "+(i+1)+",")}).click();
    }
  }
  await page.getByRole("button",{name:"Concluir"}).click();
  await page.getByRole("button",{name:"Escolher outro jogo"}).click();
  await page.getByRole("button",{name:/Jogo da Memória/}).click();
  const cards=page.locator(".kg-memory button");
  // Explore each card, then match discovered pairs.
  const values=[];
  for(let i=0;i<6;i+=2){
    await cards.nth(i).click();values[i]=await cards.nth(i).textContent();
    await cards.nth(i+1).click();values[i+1]=await cards.nth(i+1).textContent();
    await page.waitForTimeout(1000);
  }
  for(let i=0;i<6;i++)if(await cards.nth(i).isEnabled()){
    const other=values.findIndex((v,j)=>j!==i&&v===values[i]);
    await cards.nth(i).click();await cards.nth(other).click();
  }
  await page.getByRole("button",{name:"Concluir"}).click();
  await page.getByRole("button",{name:"Escolher outro jogo"}).click();
  await page.getByRole("button",{name:/Pequenos Músicos/}).click();
  for(let i=0;i<5;i++){
    await page.getByRole("button",{name:/Ouvir sequência/}).click();
    await expect(page.getByText("Agora é sua vez!")).toBeVisible();
    await page.getByRole("button",{name:/Mi/}).click();await page.getByRole("button",{name:/Mi/}).click();
    await page.getByRole("button",{name:i===4?"Concluir":"Próxima sequência"}).click();
  }
  await expect(page.getByText("Parabéns!",{exact:true})).toBeVisible();
});
test("age setting increases complexity and adult profile has no games",async({page})=>{
  await setup(page,1280,3);await openGames(page,1280);
  await expect(page.locator(".kg-age")).toHaveText("9–10 anos");
  await page.getByRole("button",{name:/Quebra-Cabeças/}).click();await expect(page.locator(".kg-puzzle button")).toHaveCount(16);
  await page.getByRole("button",{name:"Todos os jogos"}).click();
  await page.getByRole("button",{name:/Aventura dos Números/}).click();await expect(page.locator(".kg-prompt")).toContainText("vezes");
});
test("adult navigation unchanged",async({page})=>{
  await setup(page,1280,0,false);await expect(page.locator("#app-sidebar")).toBeVisible();
  await expect(page.locator("#app-sidebar").getByText("Jogos",{exact:true})).toHaveCount(0);
});

test("TV simulator uses directional focus and remote selection",async({page})=>{
  await setup(page,1280,0,true,true);
  await openGames(page,1280);
  await expect(page.locator("html")).toHaveClass(/smart-tv/);
  const cards=page.locator(".kg-card");
  await cards.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(cards.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".kg-play h1")).toHaveText("Aventura dos Números");
});

test("bundled Portuguese narration takes precedence over device voice",async({page})=>{
  await page.route("**/assets/kids-voice-manifest.json",r=>r.fulfill({json:Object.fromEntries(Array.from("AEIOU",letter=>["Encontre a letra "+letter,"0"]))}));
  await page.route("**/assets/kids-voice-0.json",r=>r.fulfill({json:Object.fromEntries(Array.from("AEIOU",letter=>["Encontre a letra "+letter,"SUQz"]))}));
  await page.addInitScript(()=>{
    window.embeddedNarration=[];
    window.Audio=class {constructor(src){this.src=src} pause(){} play(){window.embeddedNarration.push(this.src);return Promise.resolve()}};
  });
  await setup(page,390);await openGames(page,390);
  await page.getByRole("button",{name:/Mundo das Letras/}).click();
  await page.getByRole("button",{name:"Ouvir pergunta"}).click();
  await expect.poll(()=>page.evaluate(()=>window.embeddedNarration.length)).toBeGreaterThan(0);
  expect(await page.evaluate(()=>window.spoken)).toEqual([]);
  await page.getByRole("button",{name:"Desativar som"}).click();
  const count=await page.evaluate(()=>window.embeddedNarration.length);
  await page.getByRole("button",{name:"Ouvir pergunta"}).click();
  expect(await page.evaluate(()=>window.embeddedNarration.length)).toBe(count);
});

test("real bundled Faye voice plays when no system voice is installed",async({page})=>{
  await setup(page,390);
  await page.evaluate(()=>{window.speechSynthesis.getVoices=()=>[]});
  await openGames(page,390);
  await page.getByRole("button",{name:/Mundo das Letras/}).click();
  await page.getByRole("button",{name:"Ouvir pergunta"}).click();
  await expect.poll(()=>page.evaluate(()=>window.narrationPlayback.length)).toBeGreaterThan(0);
  expect(await page.evaluate(()=>window.spoken)).toEqual([]);
  await expect(page.locator(".kg-voice")).toHaveCount(0);
});

test("game fills viewport and keeps back and current round while switching immersion",async({page})=>{
  await setup(page,390);await openGames(page,390);
  await page.getByRole("button",{name:/Mundo das Letras/}).click();
  const screen=page.locator(".kg-immersive");
  await expect(screen).toBeVisible();
  expect(await screen.evaluate(el=>{const r=el.getBoundingClientRect();return r.x===0&&r.y===0&&Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2})).toBe(true);
  const prompt=await page.locator(".kg-prompt h2").textContent();
  const back=page.getByRole("button",{name:"Todos os jogos"});
  await expect(back).toBeVisible();
  await page.getByRole("button",{name:"Sair da tela cheia"}).click();
  await expect(screen).toHaveCount(0);
  await expect(page.locator(".kg-prompt h2")).toHaveText(prompt);
  await page.getByRole("button",{name:"Tela cheia",exact:true}).click();
  await expect(screen).toBeVisible();
  await expect(page.locator(".kg-prompt h2")).toHaveText(prompt);
  await back.click();
  await expect(page.locator(".kg-card")).toHaveCount(10);
});

test("immersive number game uses available portrait height and protects cutout controls",async({page})=>{
  await setup(page,390);await openGames(page,390);
  await page.getByRole("button",{name:/Aventura dos Números/}).click();
  const card=page.locator(".kg-play");
  const feedback=page.locator(".kg-feedback");
  await expect(feedback).toBeVisible();
  const dimensions=await card.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const end=el.querySelector(".kg-feedback").getBoundingClientRect();
    const choices=[...el.querySelectorAll(".kg-choice")].map(button=>button.getBoundingClientRect());
    // The background hill deliberately extends beyond the clipped panel.
    // Measure the interactive tiles instead of the decorative pseudo-element.
    const overflow=Math.max(0,...choices.map(choice=>Math.max(rect.left-choice.left,choice.right-rect.right)));
    return {bottomGap:rect.bottom-end.bottom,feedbackBottom:end.bottom,choiceHeight:choices[0].height,overflow};
  });
  expect(dimensions.bottomGap).toBeLessThan(36);
  expect(dimensions.feedbackBottom).toBeGreaterThan(740);
  expect(dimensions.choiceHeight).toBeGreaterThan(155);
  expect(dimensions.overflow).toBeLessThan(2);
  await page.evaluate(()=>document.documentElement.style.setProperty("--velyon-games-cutout-top","36px"));
  expect((await page.locator(".kg-header").boundingBox()).y).toBeGreaterThanOrEqual(36);
  await page.setViewportSize({width:320,height:600});
  await expect(page.getByRole("button",{name:"Todos os jogos"})).toBeVisible();
  await page.locator(".kg-choice").first().click();
  await expect(feedback).not.toHaveText("Escolha uma resposta.");
  await page.setViewportSize({width:820,height:390});
  await expect(page.getByRole("button",{name:"Todos os jogos"})).toBeVisible();
  await expect(page.locator(".kg-immersive")).toBeVisible();
  await page.getByRole("button",{name:"Todos os jogos"}).click();
  await expect(page.locator(".kg-card")).toHaveCount(10);
});
