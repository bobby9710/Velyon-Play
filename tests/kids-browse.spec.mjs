import {test,expect} from "@playwright/test";
test("Kids categories are exclusive and individual video recommendations refresh on every visit",async({page})=>{
  const kid="12345678-1234-1234-1234-123456789abc";
  const make=(id,title,extra)=>({id:"shared-"+id,title,kind:"Filme",genre:"Outros",description:"Teste",image:"https://example.test/cover.jpg",sourcePage:"https://example.test/video",license:"Teste",kidsApproved:true,...extra});
  const items=[
    make("music","Cantiga infantil",{genre:"Musical",youtubeId:"aaaaaaaaaaa"}),
    make("cartoon","Desenho aprovado",{genre:"Animação",youtubeId:"bbbbbbbbbbb"}),
    make("movie","Filme aprovado",{genre:"Aventura",durationMinutes:90,youtubeId:"ccccccccccc"}),
    make("video1","Aventura no jardim",{kind:"Série",genre:"Animação",seriesId:"shared-series-video",seriesTitle:"Maria Clara e JP",season:1,episode:1,youtubeId:"ddddddddddd"}),
    make("video2","Desafio da música",{kind:"Série",genre:"Musical",seriesId:"shared-series-video",seriesTitle:"Maria Clara e JP",season:1,episode:2,youtubeId:"eeeeeeeeeee"}),
    make("video3","Experiência de ciência",{kidsCategory:"videos",youtubeId:"fffffffffff"}),
    make("peppa","Canções da Peppa",{kind:"Série",genre:"Animação",seriesId:"shared-series-peppa",seriesTitle:"Peppa Pig",season:1,episode:1,youtubeId:"hhhhhhhhhhh"}),
    make("masha","Masha canta uma música",{kind:"Série",genre:"Musical",seriesId:"shared-series-masha",seriesTitle:"Masha e o urso",season:1,episode:1,youtubeId:"iiiiiiiiiii"}),
    make("nick","Nick Jr musical",{kind:"Série",genre:"Animação",seriesId:"shared-series-nick",seriesTitle:"Nick Jr",season:1,episode:1,youtubeId:"jjjjjjjjjjj"}),
    make("pending","Conteúdo não aprovado",{kidsApproved:false,kidsCategory:"videos",youtubeId:"ggggggggggg"})
  ];
  await page.setViewportSize({width:393,height:852});
  await page.route("https://**",r=>r.abort());
  await page.route("**/api/catalog-shared",r=>r.fulfill({json:{version:1,revision:1,items}}));
  await page.addInitScript(id=>{
    localStorage.setItem("velyon-profiles",JSON.stringify([{id,name:"Kids",kids:true}]));
    localStorage.setItem("velyon-active-profile",id);
    localStorage.setItem("velyon-kids-youtube","on");
    sessionStorage.setItem("velyon-profile-chosen","1");
  },kid);
  await page.goto("/");
  const home=page.locator(".kids-home"), nav=home.getByRole("navigation",{name:"Categorias do Kids"});
  await expect(home.getByRole("region",{name:"Vídeos recomendados"}).locator(".kids-video-card")).toHaveCount(3);
  await expect(home.getByRole("region",{name:"Musicais"})).toContainText("Cantiga infantil");
  await expect(home.getByRole("region",{name:"Desenhos"})).toContainText("Desenho aprovado");
  await expect(home.getByRole("region",{name:"Filmes"})).toContainText("Filme aprovado");
  await expect(home).not.toContainText("Conteúdo não aprovado");
  const lead=()=>home.locator(".kids-video-card").first().innerText();
  const start=await lead();
  await nav.getByRole("button",{name:"Vídeos",exact:true}).click();
  await expect(home.locator(".kids-video-card")).toHaveCount(3);
  await expect.poll(lead).not.toBe(start);
  const first=await lead();
  await home.getByRole("button",{name:"Atualizar vídeos"}).click();
  await expect.poll(lead).not.toBe(first);
  // Smartphone uses full-width video cards, never one small tile per channel.
  const boxes=await home.locator(".kids-video-card").evaluateAll(cards=>cards.map(c=>({x:c.getBoundingClientRect().x,w:c.getBoundingClientRect().width})));
  expect(boxes.every(b=>b.x===boxes[0].x&&b.w>300)).toBe(true);
  await expect(home).not.toContainText("Cantiga infantil");
  await nav.getByRole("button",{name:"Musicais",exact:true}).click();
  await expect(home).toContainText("Cantiga infantil");
  await expect(home).not.toContainText("Desenho aprovado");
  await expect(home).not.toContainText("Filme aprovado");
  await expect(home).not.toContainText("Aventura no jardim");
  await expect(home).not.toContainText("Maria Clara e JP");
  await expect(home).not.toContainText("Peppa Pig");
  await expect(home).not.toContainText("Masha e o urso");
  await expect(home).not.toContainText("Nick Jr");
  await expect(home.locator(".kids-mix-panel")).toContainText("1 vídeos · 1 playlists");
  await nav.getByRole("button",{name:"Desenhos",exact:true}).click();
  await expect(home).toContainText("Desenho aprovado");
  await expect(home).not.toContainText("Cantiga infantil");
  await expect(home).toContainText("Peppa Pig");
  await expect(home).toContainText("Masha e o urso");
  await expect(home).toContainText("Nick Jr");
  await nav.getByRole("button",{name:"Filmes",exact:true}).click();
  await expect(home).toContainText("Filme aprovado");
  await expect(home).not.toContainText("Desenho aprovado");
  await nav.getByRole("button",{name:"Vídeos",exact:true}).click();
  await expect(home.locator(".kids-video-card")).toHaveCount(3);
  const beforeReload=await lead();
  await page.reload();
  await expect(home.locator(".kids-video-card")).toHaveCount(3);
  await expect.poll(lead).not.toBe(beforeReload);
});
