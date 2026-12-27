import {useEffect,useRef,useState} from "react";
import type {Item} from "./catalog";
import type {EpisodeCues} from "./episodeCues";
import {drivePlaybackSources} from "./DrivePlayer";
import {scanDriveChapters} from "./driveEpisodeChapters";
import {scanEpisode} from "./episodeScan";
import {mergeRecognizedCues} from "./episodeRecognition";
import {recognizeCombinedCues} from "./episodeCombinedCues";
import {scanEpisodeAcoustic} from "./episodeAcousticScan";
import type {AcousticScan} from "./episodeAcoustic";
import {cuesFromPeers,mergePeerCandidates} from "./autoDriveEpisodeCues";
import {loadScanCheckpoint,saveScanCheckpoint,clearScanCheckpoint,type ScanRow} from "./episodeScanCheckpoint";

type Candidate={item:Item;cues:EpisodeCues;selected:boolean};
const hasCues=(c:EpisodeCues)=>c.intro!==undefined||c.creditsStart!==undefined;
export default function DriveEpisodeScanPanel({episodes,busy,onSave}:{episodes:Item[];busy:boolean;onSave:(rows:Candidate[])=>Promise<void>}){
 const [rows,setRows]=useState<Candidate[]>([]),[status,setStatus]=useState(""),[scanning,setScanning]=useState(false);
 const task=useRef<AbortController|null>(null);
 const ids=episodes.map(e=>e.id),key=JSON.stringify(episodes.map(e=>[e.id,e.driveId,e.season,e.episode]));
 function show(results:ScanRow[]){
  const found=episodes.flatMap((item,i)=>{
   const current=results[i];if(!current)return [];
   const peerRows=results.filter((r,j)=>j!==i&&r.signature&&Math.abs(j-i)<=4&&episodes[j]?.season===item.season).sort((a,b)=>Math.abs(ids.indexOf(a.id)-i)-Math.abs(ids.indexOf(b.id)-i)).slice(0,4);
   const peers=peerRows.map(r=>r.signature!);
   const visual=current.signature?cuesFromPeers(current.signature,peers):{};
   const audioPeers=peerRows.flatMap(r=>r.signature&&r.acoustic?[{visual:r.signature,acoustic:r.acoustic}]:[]);
   const combined=current.signature&&current.acoustic?recognizeCombinedCues({visual:current.signature,acoustic:current.acoustic},audioPeers):{};
   const merged=mergeRecognizedCues(current.cues,mergePeerCandidates(visual,combined));
   const cues:EpisodeCues={intro:item.intro===undefined?merged.intro:undefined,creditsStart:item.creditsStart===undefined?merged.creditsStart:undefined};
   return hasCues(cues)?[{item,cues,selected:false}]:[];
  });
  setRows(found);setStatus(`${found.length} episódio(s) com sugestões. ${results.filter(r=>!r.signature&&!hasCues(r.cues)).length} sem marcações ou análise visual. Revise antes de salvar.`);
 }
 useEffect(()=>{
  const previous=loadScanCheckpoint(key,ids);
  if(previous.length===episodes.length&&previous.length&&previous.every(r=>r.acoustic!==undefined||r.cues.intro&&r.cues.creditsStart!==undefined))show(previous);
  else if(previous.length)setStatus(`Análise recuperável: ${previous.length}/${episodes.length} episódios concluídos.`);
  return()=>task.current?.abort();
 },[key]);
 async function scan(restart=false){
  if(scanning||busy)return;
  if(restart)clearScanCheckpoint();
  const controller=new AbortController();task.current=controller;setScanning(true);setRows([]);
  const results=loadScanCheckpoint(key,ids);let persisted=true;
  try{
   for(let i=0;i<episodes.length;i++){
    if(controller.signal.aborted)return;
    const item=episodes[i],url=drivePlaybackSources(item)?.[0],previous=results[i];
    if(previous&&(previous.acoustic!==undefined||previous.cues.intro&&previous.cues.creditsStart!==undefined))continue;
    setStatus(`Analisando episódio ${i+1} de ${episodes.length}…${persisted?"":" (progresso não salvo neste navegador)"}`);
    let cues:EpisodeCues=previous?.cues??item,signature=previous?.signature??null,acoustic:AcousticScan|null=null;
    if(url){
     if(!previous){const timeout=new AbortController(),stop=()=>timeout.abort();controller.signal.addEventListener("abort",stop,{once:true});
     const timer=setTimeout(stop,15000);
     try{cues=mergeRecognizedCues(item,await scanDriveChapters(url,timeout.signal))}finally{clearTimeout(timer);controller.signal.removeEventListener("abort",stop)}}
     if(controller.signal.aborted)return;
     if(!cues.intro||cues.creditsStart===undefined){
      if(!signature)signature=await scanEpisode({url},controller.signal,180000);
      if(!controller.signal.aborted){setStatus(`Analisando áudio do episódio ${i+1} de ${episodes.length}…`);acoustic=await scanEpisodeAcoustic(url,controller.signal)}
     }
    }
    if(controller.signal.aborted)return;
    results[i]={id:item.id,source:url??"",cues:{intro:cues.intro,creditsStart:cues.creditsStart},signature,acoustic};
    persisted=saveScanCheckpoint(key,results);
   }
   if(!controller.signal.aborted)show(results);
  }catch(e){setStatus("Análise interrompida: "+String(e))}
  finally{if(task.current===controller){task.current=null;setScanning(false);if(controller.signal.aborted)setStatus("Análise pausada. "+(persisted?"Progresso anterior disponível para retomar.":"Não foi possível persistir o progresso."))}}
 }
 return <section className="catalog-editor" aria-label="Analisar temporada do Drive">
  <h4>Aberturas e créditos da temporada</h4>
  <p>Analisa até 100 episódios, um arquivo por vez, usando somente leituras parciais. Combina imagem e áudio sem guardar a mídia. Sugestões exigem sua revisão. Use apenas conteúdos autorizados.</p>
  <button type="button" data-focusable disabled={busy||scanning||!episodes.length||episodes.length>100} onClick={()=>void scan()}>Analisar / retomar temporada ({episodes.length})</button>
  {!scanning&&<button type="button" data-focusable disabled={busy||!episodes.length||episodes.length>100} onClick={()=>void scan(true)}>Recomeçar análise</button>}
  {scanning&&<button type="button" data-focusable onClick={()=>task.current?.abort()}>Cancelar análise</button>}
  {status&&<p role="status">{status}</p>}
  {rows.map((row,i)=><label key={row.item.id}><input type="checkbox" checked={row.selected} disabled={busy||scanning} onChange={e=>setRows(previous=>previous.map((entry,j)=>i===j?{...entry,selected:e.target.checked}:entry))}/> E{row.item.episode} · {row.item.title} {row.cues.intro&&` · Abertura ${row.cues.intro.start.toFixed(1)}–${row.cues.intro.end.toFixed(1)} s`} {row.cues.creditsStart!==undefined&&` · Créditos ${row.cues.creditsStart.toFixed(1)} s`}</label>)}
  {!!rows.length&&<button type="button" data-focusable disabled={busy||scanning||!rows.some(r=>r.selected)} onClick={async()=>{try{await onSave(rows.filter(r=>r.selected));setRows([]);setStatus("Marcações selecionadas salvas.")}catch(e){setStatus(String(e))}}}>Salvar marcações revisadas</button>}
 </section>;
}
