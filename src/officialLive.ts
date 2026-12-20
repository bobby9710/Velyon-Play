import type {Item} from "./catalog.ts";

export type OfficialStation = {id:string;title:string;genre:string;region?:"RS";channelId?:string;handle?:string;sourcePage:string;epgId:string;aliases?:string[]};
export const officialStations: readonly OfficialStation[] = [
 {id:"camara-poa",title:"TV Câmara Porto Alegre",genre:"Legislativo",region:"RS",channelId:"UC-0IsdHsbWQcZolu66jkQZQ",sourcePage:"https://www.camarapoa.rs.gov.br/institucional/tvcamara",epgId:"TVCamaraPortoAlegre.br",aliases:["TV Câmara POA"]},
 {id:"assembleia-rs",title:"TV Assembleia RS",genre:"Legislativo",region:"RS",channelId:"UC9G3uMUKV9iMveYzX2pce1w",sourcePage:"https://ww4.al.rs.gov.br/tv-assembleia",epgId:"TVAssembleiaRS.br",aliases:["TV Assembleia"]},
 {id:"cnn-brasil",title:"CNN Brasil",genre:"Notícias",channelId:"UCvdwhh_fDyWccR42-rReZLw",sourcePage:"https://www.youtube.com/@CNNbrasil",epgId:"CNNBrasil.br"},
 {id:"sbt-news",title:"SBT News",genre:"Notícias",handle:"sbtnews",sourcePage:"https://sbtnews.sbt.com.br/",epgId:"SBTNews.br"},
 {id:"record-news",title:"Record News",genre:"Notícias",handle:"recordnews",sourcePage:"https://www.youtube.com/@recordnews",epgId:"RecordNews.br"},
 {id:"discovery-brasil",title:"Discovery Brasil · lives oficiais",genre:"Documentários",channelId:"UCt6iLNEJT6v9VHm9hQ04W6g",sourcePage:"https://www.youtube.com/@DiscoveryBR",epgId:"DiscoveryBrasilYouTube.br"},
 {id:"history-brasil",title:"History Brasil · lives oficiais",genre:"Documentários",channelId:"UCRP5p2RfxJgnKyWgve5pJ-Q",sourcePage:"https://www.youtube.com/@CanalHistory",epgId:"HistoryBrasilYouTube.br"},
 {id:"discovery-kids",title:"Discovery Kids Brasil · lives oficiais",genre:"Desenhos",channelId:"UCb7mSDa6UVj6ZEbvpd8_iyg",sourcePage:"https://www.youtube.com/@DiscoveryKidsBR",epgId:"DiscoveryKidsBrasilYouTube.br"},
];
export const officialStation = (id:unknown) => typeof id==="string"?officialStations.find(s=>s.id===id):undefined;
const normalized = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const epgKey = (s?:string) => s?.toLowerCase().split("@")[0];
export function withOfficialChannels(items:Item[], icon:string):Item[] {
 const result=[...items];
 for(const s of officialStations) {
   const names=new Set([s.title,...(s.aliases??[])].map(normalized));
   const matching=result.filter(i=>i.kind==="Canal"&&(epgKey(i.epgId)===epgKey(s.epgId)||(!i.epgId&&names.has(normalized(i.title)))));
   // Only merge when identity is established; do not combine regional broadcasters
   // or paid cable feeds with their separately named free YouTube channels.
   if(matching.length){
     const primary=matching[0];
     const index=result.indexOf(primary);
     result[index]={...primary,officialLiveId:s.id,sourcePage:primary.sourcePage??s.sourcePage};

   }else result.push({id:"official-live-"+s.id,title:s.title,kind:"Canal",genre:s.genre,description:"Transmissões públicas do canal oficial, quando disponíveis para incorporação. Não representa a grade completa da TV por assinatura.",image:icon,sourcePage:s.sourcePage,epgId:s.epgId,officialLiveId:s.id});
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
export type LiveResolution = {state:"available";videoId:string;checkedAt:number}|{state:"offline"|"unknown";checkedAt:number};
export const videoIdPattern=/^[A-Za-z0-9_-]{11}$/;
export function parseLiveResolution(value:unknown):LiveResolution {
 const v=value as LiveResolution;
 if(!v||!["available","offline","unknown"].includes(v.state)||!Number.isSafeInteger(v.checkedAt)||v.checkedAt<0||
  (v.state==="available"&&(typeof v.videoId!=="string"||!videoIdPattern.test(v.videoId))))throw Error("Status de transmissão inválido");
 return v;
}
