import {useEffect,useState} from "react";
import {ArrowLeft,ChevronRight,RefreshCw} from "lucide-react";
import {apiFetch} from "./apiBase";
import type {Item} from "./catalog";
import EmbeddedPlayer from "./EmbeddedPlayer";
import {officialStation,parseLiveResolution,type LiveResolution} from "./officialLive";
import {observeLive} from "./liveHealth";
import PlaybackLoader from "./PlaybackLoader";

export default function OfficialLivePlayer({item,onClose,onChannel}:{item:Item;onClose:()=>void;onChannel?:(delta:number)=>void}){
 const [result,setResult]=useState<LiveResolution|null>(null),[attempt,setAttempt]=useState(0);
 const station=officialStation(item.officialLiveId);
 useEffect(()=>{
   if(!station)return;
   const controller=new AbortController();
   let active=true;const timer=setTimeout(()=>controller.abort(),24000);
   setResult(null);
   void (async()=>{
     let row:LiveResolution;
     try{
       const response=await apiFetch("/api/guardian?station="+encodeURIComponent(station.id),{signal:controller.signal});
       if(!response.ok)throw Error("Consulta indisponível");
       row=parseLiveResolution(await response.json());
     }catch{row={state:"unknown",checkedAt:Date.now()}}
     clearTimeout(timer);if(!active)return;
     setResult(row);observeLive(item.id,item.title,row.state,row.checkedAt);
   })();
   return()=>{active=false;clearTimeout(timer);controller.abort()};
 },[item.id,station,attempt]);
 const retry=()=>{setResult(null);setAttempt(n=>n+1)};
 if(result?.state==="available")return <EmbeddedPlayer key={item.id+":"+result.videoId+":"+attempt} item={{...item,stream:undefined,sources:[],spallaLiveId:undefined,youtubeId:result.videoId}} onClose={onClose} onChannel={onChannel} onReconnect={retry}/>;
 return <div className="player-overlay premium-player live-player official-live-player">
   <header><button data-focusable autoFocus onClick={onClose}><ArrowLeft/> Voltar</button><strong>{item.title}</strong><button data-focusable aria-label="Canal anterior" onClick={()=>onChannel?.(-1)}><ArrowLeft/> Anterior</button><button data-focusable aria-label="Próximo canal" onClick={()=>onChannel?.(1)}>Próximo <ChevronRight/></button></header>
   {!result&&station?<PlaybackLoader/>:<section className="official-live-message" role="status">
     <h2>{result?.state==="offline"?"Nenhuma transmissão oficial disponível agora":"Não foi possível confirmar a transmissão"}</h2>
     <p>O Velyon utiliza apenas lives públicas do canal oficial que permitem incorporação. A programação pode mudar durante o dia.</p>
     <button data-focusable className="primary" onClick={retry}><RefreshCw size={18}/> Consultar novamente</button>
     {station&&<a className="secondary" data-focusable href={station.sourcePage} target="_blank" rel="noreferrer">Abrir fonte oficial</a>}
   </section>}
 </div>
}
