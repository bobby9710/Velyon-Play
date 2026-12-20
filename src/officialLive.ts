import type {Item} from "./catalog.ts";

export type OfficialStation={id:string;title:string;genre:string;region?:"RS";sourcePage:string;epgId:string;stream:string;logo:string};
// Only sources published by the broadcaster and observed decoding real video.
// No speculative YouTube cards, extracted player URLs or subscription feeds.
export const officialStations:readonly OfficialStation[]=[
 {id:"assembleia-rs",title:"TV Assembleia RS",genre:"Legislativo",region:"RS",sourcePage:"https://ww4.al.rs.gov.br/tv-assembleia",epgId:"TVAssembleiaRS.br",stream:"https://ott01.al.rs.gov.br/meevaor/service3/index.m3u8",logo:"assembleia-rs.png"},
 {id:"tve-rs",title:"TVE RS",genre:"Cultura e educação",region:"RS",sourcePage:"https://www.tve.com.br/inicial",epgId:"TVERS.br",stream:"https://streaming.procergs.com.br:8443/tve/smil:tve-s.smil/playlist.m3u8",logo:"tve-rs.png"},
 {id:"camara-federal",title:"TV Câmara",genre:"Legislativo",sourcePage:"https://www.camara.leg.br/tv/como-sintonizar",epgId:"TVCamara.br",stream:"https://stream3.camara.gov.br/tv1/manifest.m3u8",logo:"tv-camara.jpg"},
 {id:"tv-brasil",title:"TV Brasil",genre:"Variedades",sourcePage:"https://tvbrasil.ebc.com.br/webtv",epgId:"TVBrasil.br",stream:"https://tvbrasil-stream.ebc.com.br/index.m3u8",logo:"tv-brasil.png"},
 {id:"canal-gov",title:"Canal Gov",genre:"Notícias",sourcePage:"https://canalgov.ebc.com.br/ao-vivo",epgId:"CanalGov.br",stream:"https://canalgov-stream.ebc.com.br/index.m3u8",logo:"canal-gov.png"},
];
export const officialStation=(id:unknown)=>typeof id==="string"?officialStations.find(s=>s.id===id):undefined;
const normalized=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const epgKey=(s?:string)=>s?.toLowerCase().split("@")[0];
export function withOfficialChannels(items:Item[],assetBase="/"):Item[]{
 const result=[...items];
 for(const s of officialStations){
   const index=result.findIndex(i=>i.kind==="Canal"&&(epgKey(i.epgId)===epgKey(s.epgId)||(!i.epgId&&normalized(i.title)===normalized(s.title))));
   const primary=index>=0?result[index]:undefined;
   const official:Item={
    ...(primary??{id:"official-live-"+s.id,kind:"Canal",description:"Transmissão pública da emissora, reproduzida em teste real no navegador.",epgId:s.epgId}),
    title:s.title,genre:s.genre,stream:s.stream,
    // Preserve alternate sources for the existing catalog, but prefer the verified broadcaster URL.
    sources:[...new Set([primary?.stream,...(primary?.sources??[])].filter((url):url is string=>!!url&&url!==s.stream))],
    image:assetBase+"assets/live/"+s.logo,sourcePage:s.sourcePage,officialLiveId:s.id,
   };
   if(index>=0)result[index]=official;else result.push(official);
 }
 return result;
}
export function channelCategory(genre:string){
 const g=normalized(genre);
 if(/news|noticia|jornalismo/.test(g))return "Notícias";
 if(/document|science|nature|ciencia/.test(g))return "Documentários";
 if(/children|kids|desenho|infantil|cartoon|animation|animacao/.test(g))return "Desenhos";
 if(/movie|filme|cinema/.test(g))return "Filmes";
 if(/series|seriado/.test(g))return "Séries";
 if(/sport|esport|futebol/.test(g))return "Esportes";
 if(/educa|cultur/.test(g))return "Cultura e educação";
 if(/legislat|public|government/.test(g))return "Legislativo";
 if(/relig/.test(g))return "Religioso";
 if(/regional|local/.test(g))return "Regional";
 if(/music/.test(g))return "Música";
 return genre.trim()||"Variedades";
}
