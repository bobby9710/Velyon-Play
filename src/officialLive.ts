import type {Item} from "./catalog.ts";
import {liveIdentity} from "./liveIdentity.ts";

export type OfficialStation={id:string;title:string;genre:string;categories?:readonly string[];region?:"RS";sourcePage:string;epgId:string;stream:string;logo:string};
// Only sources published by the broadcaster and observed decoding real video.
// No speculative YouTube cards, extracted player URLs or subscription feeds.
export const officialStations:readonly OfficialStation[]=[
 {id:"assembleia-rs",title:"TV Assembleia RS",genre:"Legislativo",region:"RS",sourcePage:"https://ww4.al.rs.gov.br/tv-assembleia",epgId:"TVAssembleiaRS.br",stream:"https://ott01.al.rs.gov.br/meevaor/service3/index.m3u8",logo:"assembleia-rs.png"},
 {id:"tve-rs",title:"TVE RS",genre:"Cultura e educação",region:"RS",sourcePage:"https://www.tve.com.br/inicial",epgId:"TVERS.br",stream:"https://streaming.procergs.com.br:8443/tve/smil:tve-s.smil/playlist.m3u8",logo:"tve-rs.png"},
 {id:"camara-federal",title:"TV Câmara",genre:"Legislativo",sourcePage:"https://www.camara.leg.br/tv/como-sintonizar",epgId:"TVCamara.br",stream:"https://stream3.camara.gov.br/tv1/manifest.m3u8",logo:"tv-camara.jpg"},
 {id:"tv-brasil",title:"TV Brasil",genre:"Variedades",sourcePage:"https://tvbrasil.ebc.com.br/webtv",epgId:"TVBrasil.br",stream:"https://tvbrasil-stream.ebc.com.br/index.m3u8",logo:"tv-brasil.png"},
 {id:"canal-gov",title:"Canal Gov",genre:"Notícias",sourcePage:"https://canalgov.ebc.com.br/ao-vivo",epgId:"CanalGov.br",stream:"https://canalgov-stream.ebc.com.br/index.m3u8",logo:"canal-gov.png"},
 {"id":"pampa","title":"TV Pampa","genre":"Regional","sourcePage":"https://www.tvpampa.com.br/aovivo/","epgId":"TVPampa.br","stream":"https://video04.logicahost.com.br/tvpampa/tvpampa/playlist.m3u8","logo":"pampa.png","region":"RS","categories":["Notícias","Variedades"]},
 {"id":"masper","title":"Masper TV","genre":"Regional","sourcePage":"https://www.maspertv.com.br/ao-vivo/","epgId":"MasperTV.br","stream":"https://tv02.zas.media:1936/masper/masper/playlist.m3u8","logo":"masper.png","region":"RS","categories":["Variedades"]},
 {"id":"rede-brasil","title":"Rede Brasil","genre":"Variedades","sourcePage":"https://www.redebrasileiradetv.com.br/","epgId":"RedeBrasil.br","stream":"https://redebrasileira.nuvemplay.live/hls/stream.m3u8","logo":"rede-brasil.png","categories":["Filmes","Séries","Desenhos","Notícias"]},
 {"id":"cultura","title":"TV Cultura","genre":"Cultura e educação","sourcePage":"https://tvcultura.com.br/aovivo/","epgId":"TVCultura.br","stream":"https://player-tvcultura.stream.uol.com.br/live/tvcultura.m3u8","logo":"cultura.png","categories":["Desenhos","Notícias"]},
 {"id":"rs-sports","title":"RS Sports","genre":"Esportes","sourcePage":"https://www.rsnewswebtv.com.br/pagina/links-m3u8rtmp-dos-canais-da-rs-news","epgId":"RSSports.br","stream":"https://video07.logicahost.com.br/rssports01/rssports01/playlist.m3u8","logo":"rsnews.png"},
 {id:"rs-sports-2",title:"RS Sports 2",genre:"Esportes",sourcePage:"https://www.rsnewswebtv.com.br/pagina/links-m3u8rtmp-dos-canais-da-rs-news",epgId:"RSSports2.br",stream:"https://video07.logicahost.com.br/rssports02/rssports02/playlist.m3u8",logo:"rsnews.png"},
 {id:"rs-sports-3",title:"RS Sports 3",genre:"Esportes",sourcePage:"https://www.rsnewswebtv.com.br/pagina/links-m3u8rtmp-dos-canais-da-rs-news",epgId:"RSSports3.br",stream:"https://video07.logicahost.com.br/rssports03/rssports03/playlist.m3u8",logo:"rsnews.png"},
 {id:"rs-sports-4",title:"RS Sports 4",genre:"Esportes",sourcePage:"https://www.rsnewswebtv.com.br/pagina/links-m3u8rtmp-dos-canais-da-rs-news",epgId:"RSSports4.br",stream:"https://video07.logicahost.com.br/rssports04/rssports04/playlist.m3u8",logo:"rsnews.png"},
 {id:"latinasat",title:"TV LatinaSat",genre:"Variedades",sourcePage:"https://www.latinasat.com.br/",epgId:"TVLatinaSat.br",stream:"https://www.latinasat.com.br/hls/live/stream/index.m3u8",logo:"latinasat.png"},
 {"id":"qdm","title":"Rede QDM","genre":"Variedades","sourcePage":"https://redeqdmdetelevisao.com.br/dados-pra-operadora/","epgId":"RedeQDM.br","stream":"https://stmv1.transmissaodigital.com/redeqdm/redeqdm/playlist.m3u8","logo":"qdm.png"},
];
export const officialStation=(id:unknown)=>typeof id==="string"?officialStations.find(s=>s.id===id):undefined;
const normalized=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const epgKey=liveIdentity;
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
 // These public HLS URLs are explicitly published in the broadcasters' own live players.
 // Preserve existing IPTV IDs, primary URL, logo and preferences; no new duplicate cards.
 const alternatives:Readonly<Record<string,string>>={
   "istv.br":"https://video10.logicahost.com.br/redeistv/redeistv/playlist.m3u8",
   "combrasil.br":"https://br5093.streamingdevideo.com.br/abc/abc/playlist.m3u8",
 };
 for(let index=0;index<result.length;index++){
   const channel=result[index];
   const identity=epgKey(channel.epgId);
   const alternative=channel.kind==="Canal"&&identity?alternatives[identity]:undefined;
   if(alternative)result[index]={...channel,sources:[...new Set([...(channel.sources??[]),alternative])].filter(url=>url!==channel.stream)};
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

// Mixed schedules can appear in more than one TV filter, without duplicating cards.
export function channelCategories(item:Pick<Item,"genre"|"officialLiveId">){
 return [...new Set([...item.genre.split(";").map(channelCategory),...(officialStation(item.officialLiveId)?.categories??[])])];
}
