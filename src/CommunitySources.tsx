import {FileVideo, ListVideo, Film} from "lucide-react";
import {useState} from "react";
import {normalizeLink,drivePreview} from "./communitySource";

const formats=[
  ["YouTube","Cole o link de um vídeo individual do YouTube, inclusive youtu.be."],
  ["Google Drive","Compartilhe um arquivo de vídeo como leitor com qualquer pessoa que tenha o link. Cole o link do arquivo, não da pasta."],
  ["MP4","Cole o endereço HTTPS direto do arquivo .mp4."],
  ["WebM","Cole o endereço HTTPS direto do arquivo .webm."],
  ["M3U8","Cole o endereço HTTPS direto da lista de reprodução HLS (.m3u8)."],
  ["MKV","Link HTTPS direto. O player nativo pode abrir MKV; a web e a TV dependem dos codecs. Prefira converter para MP4 para maior compatibilidade."]
];
function SourceIcon({index}:{index:number}){
  if(index===0)return <svg aria-hidden="true" viewBox="0 0 24 24">
    <rect x="0" y="4" width="24" height="16" rx="5" fill="#ff0033"/>
    <path fill="white" d="M10 8v8l7-4z"/>
  </svg>;
  if(index===1)return <svg aria-hidden="true" viewBox="0 0 24 24">
    <path fill="#00832d" d="M8 2h8l-4 7z"/><path fill="#00ac47" d="M8 2l4 7-4 7H0z"/>
    <path fill="#ffba00" d="M16 2l8 14h-8l-4-7z"/><path fill="#2684fc" d="M8 16h8l4 7H4z"/>
    <path fill="#0066da" d="M0 16h8l-4 7z"/><path fill="#ea4335" d="M16 16h8l-4 7z"/>
  </svg>;
  const Icon=[FileVideo,Film,ListVideo,FileVideo][index-2];
  return <Icon aria-hidden="true" color={["#b69aff","#61d3ff","#63dfba","#a78bfa"][index-2]}/>;
}
function detect(value:string){
  try{
    const url=normalizeLink(value);
    if(drivePreview(url))return 1;
    const parsed=new URL(url);
    if(parsed.hostname==="www.youtube.com")return 0;
    return formats.findIndex(([name])=>parsed.pathname.toLowerCase().endsWith("."+name.toLowerCase()));
  }catch{return -1}
}
export default function CommunitySources({url}:{url:string}){
  const [choice,choose]=useState(-1);
  const active=detect(url);
  const index=active>=0?active:choice;
  return <>
    <div className="vc-sources" role="group" aria-label="Fontes e formatos aceitos">
      {formats.map(([name],i)=><button type="button" key={name} data-focusable aria-pressed={index===i}
        onClick={()=>{choose(i);document.getElementById("vc-link")?.focus()}}>
        <SourceIcon index={i}/>{name}
      </button>)}
    </div>
    <p id="vc-help" aria-live="polite">{index<0?"Cole o link do vídeo ou selecione uma opção para ver como compartilhar.":formats[index][1]}</p>
  </>;
}
