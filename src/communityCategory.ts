import type {ImportDraft} from "./catalogImport.ts";

export type CommunityCategory="Shorts"|"Filme"|"Série"|"Dorama"|"Anime"|"Curta"|"Documentário";
const normalized=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();

export function communityCategory(d:ImportDraft):CommunityCategory{
  if(normalized(d.genre)==="shorts")return "Shorts";
  if(d.kind==="Anime")return "Anime";
  if(d.kind==="Série")return /\b(doramas?|[kjc][- ]?drama)\b/.test(normalized(d.genre))?"Dorama":"Série";
  if(/\bdocumentari[oa]s?\b/.test(normalized(d.genre)))return "Documentário";
  if(/\b(curta|curtas|curta-metragem)\b/.test(normalized(d.genre))||
    (d.durationMinutes!==undefined&&d.durationMinutes>0&&d.durationMinutes<40))return "Curta";
  return "Filme";
}
const folderNames:Record<CommunityCategory,string>={Shorts:"Shorts",Filme:"Filmes","Série":"Séries",Dorama:"Doramas",Anime:"Animes",Curta:"Curtas","Documentário":"Documentários"};
export const folderName=(s:string)=>Array.from(s.normalize("NFC").replace(/[\\/\x00-\x1f\x7f]/g," ").replace(/\s+/g," ").trim()).slice(0,140).join("")||"Sem título";
export function uploadFolders(d:ImportDraft){
  const episodic=d.kind!=="Filme";
  return [folderNames[communityCategory(d)],folderName(episodic?d.seriesTitle:d.title),...(episodic?["Temporada "+String(d.season).padStart(2,"0")]:[])];
}
export function uploadName(d:ImportDraft,id:string,original:string){
  const extension=original.toLowerCase().endsWith(".mp4")?".mp4":".webm";
  const episode=d.kind!=="Filme"?"S"+String(d.season).padStart(2,"0")+"E"+String(d.episode).padStart(2,"0")+" - ":"";
  return episode+folderName(d.title)+" - "+id.slice(0,8)+extension;
}
