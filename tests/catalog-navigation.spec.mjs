import {test,expect} from "@playwright/test";

const common={kind:"Filme",genre:"Drama",description:"Conteúdo fictício de teste",image:"https://fixture.invalid/cover.jpg",stream:"https://fixture.invalid/video.mp4",sourcePage:"https://fixture.invalid/video.mp4",license:"Fixture",durationMinutes:90,year:2024,addedAt:2000000000000};
const film=(id,title,extra={})=>({...common,id:"shared-"+id,title,...extra});
const rows=[
  film("catalog-drama","Filme de teste drama"),
  film("catalog-comedy","Filme de teste comédia",{genre:"Comédia"}),
  film("catalog-short","Curta de teste",{genre:"Curta",durationMinutes:8}),
  ...[1,2].map(episode=>film("catalog-series-"+episode,"Episódio "+episode,{kind:"Série",seriesId:"shared-series-catalog-series",seriesTitle:"Série de teste",season:1,episode})),
  film("catalog-dorama","Episódio 1",{kind:"Série",genre:"Dorama",seriesId:"shared-series-catalog-dorama",seriesTitle:"Dorama de teste",season:1,episode:1}),
  film("catalog-anime","Episódio 1",{kind:"Anime",genre:"Aventura",seriesId:"shared-series-catalog-anime",seriesTitle:"Anime de teste",season:1,episode:1,subtitleLanguages:["pt-BR"]})
];
for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:1280,height:720}]){
  test("catálogo unificado, filtros e agrupamento "+viewport.width,async({page})=>{
    await page.setViewportSize(viewport);
    await page.route("https://**",r=>r.abort());
    let calls=0;
    await page.route("**/api/catalog-shared**",r=>{calls++;return r.fulfill({json:{format:2,version:1,revision:12,items:rows,settings:{},scopedQueries:true,searchQueries:true,nextCursor:null}})});
    await page.goto(viewport.width===1280?"/?tv=1":"/");
    await expect(page.getByRole("region",{name:"Adicionados recentemente"}).getByRole("button",{name:"Filme de teste drama",exact:true})).toBeVisible();
    if(viewport.width===390)await page.getByRole("button",{name:"Abrir menu",exact:true}).click();
    const nav=page.getByRole("navigation",{name:"Menu do Velyon"});
    await expect(nav.getByRole("button",{name:"Filmes",exact:true})).toHaveCount(0);
    await nav.getByRole("button",{name:"Catálogo",exact:true}).click();
    const filters=page.getByRole("navigation",{name:"Categorias do catálogo"});
    const cards=page.locator(".media-card");
    await expect(page.locator("main h1")).toHaveText("Catálogo");
    await page.getByLabel("Buscar conteúdo").fill("Série de teste");
    await expect(cards.filter({hasText:"Série de teste"})).toHaveCount(1);
    const initial=calls;
    async function choose(name){await filters.getByRole("button",{name,exact:true}).click();await expect(filters.getByRole("button",{name,exact:true})).toHaveAttribute("aria-pressed","true");}
    await choose("Filmes");
    await page.getByLabel("Buscar conteúdo").fill("Filme de teste");
    await page.getByLabel("Gênero",{exact:true}).selectOption("Comédia");
    await expect(cards.filter({hasText:"Filme de teste comédia"})).toHaveCount(1);
    await expect(cards.filter({hasText:"Filme de teste drama"})).toHaveCount(0);
    await choose("Séries");
    await page.getByLabel("Buscar conteúdo").fill("Série de teste");
    await expect(cards.filter({hasText:"Série de teste"})).toHaveCount(1);
    await choose("Doramas");
    await page.getByLabel("Buscar conteúdo").fill("Dorama de teste");
    await expect(cards.filter({hasText:"Dorama de teste"})).toHaveCount(1);
    await expect(cards.filter({hasText:"Série de teste"})).toHaveCount(0);
    await choose("Animes");
    await page.getByLabel("Buscar conteúdo").fill("Anime de teste");
    await page.getByRole("button",{name:"Legendados PT-BR"}).click();
    await expect(cards.filter({hasText:"Anime de teste"})).toHaveCount(1);
    await choose("Curtas");
    await page.getByLabel("Buscar conteúdo").fill("Curta de teste");
    await expect(cards.filter({hasText:"Curta de teste"})).toHaveCount(1);
    await choose("Todos");
    await page.getByLabel("Buscar conteúdo").fill("Filme de teste");
    await expect(cards.filter({hasText:"Filme de teste drama"})).toHaveCount(1);
    expect(calls).toBe(initial);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });
}
