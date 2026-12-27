export const metadataProviders=["TMDB","TheTVDB","TVmaze","OMDb","Fanart.tv"] as const;
export type MetadataProvider=(typeof metadataProviders)[number];
export const metadataLinks:Record<MetadataProvider,string>={
  TMDB:"https://www.themoviedb.org/",TheTVDB:"https://thetvdb.com/",TVmaze:"https://www.tvmaze.com/",OMDb:"https://www.omdbapi.com/","Fanart.tv":"https://fanart.tv/"
};
export function parseMetadataSources(value:unknown):MetadataProvider[]|undefined{
  if(value===undefined)return;
  if(!Array.isArray(value)||value.length>metadataProviders.length||value.some(v=>!metadataProviders.includes(v as MetadataProvider)))throw Error("Fonte de metadados inválida.");
  return [...new Set(value)] as MetadataProvider[];
}

export type MetadataMatch={id:number|string;provider?:MetadataProvider;title:string;year:string;aliases?:string[]};
export function sameMetadataTitle(a:string,b:string){
  const key=(v:string)=>v.normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  return key(a)===key(b);
}
