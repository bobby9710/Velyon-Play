import {useEffect,useRef,useState} from "react";
import type {Item} from "./catalog";
import type {EpisodeCues} from "./episodeCues";
import {drivePlaybackSources} from "./DrivePlayer";
import {scanDriveChapters} from "./driveEpisodeChapters";
import {scanEpisode} from "./episodeScan";
import {mergeRecognizedCues,recognizeRepeatedSequences,type EpisodeSignature} from "./episodeRecognition";

type Candidate={item:Item;cues:EpisodeCues;selected:boolean};
const hasCues=(c:EpisodeCues)=>c.intro!==undefined||c.creditsStart!==undefined;
export default function DriveEpisodeScanPanel({episodes,busy,onSave}:{episodes:Item[];busy:boolean;onSave:(rows:Candidate[])=>Promise<void>}){
 const [rows,setRows]=useState<Candidate[]>([]),[status,setStatus]=useState(""),[scanning,setScanning]=useState(false);
 const task=useRef<AbortController|null>(null);
 useEffect(()=>()=>task.current?.abort(),[]);
 async function scan(){
  if(scanning||busy)return;
  const controller=new AbortController();task.current=controller;setScanning(true);setRows([]);setStatus("");
  const confirmed=new Map<string,EpisodeCues>(),signatures=new Map<string,EpisodeSignature>();
  let unavailable=0;
  try{
   for(let i=0;i<episodes.length;i++){
    if(controller.signal.aborted)return;
    const item=episodes[i],url=drivePlaybackSources(item)?.[0];
    setStatus(`Analisando episódio ${i+1} de ${episodes.length}…`);
    if(!url)continue;
    const timeout=new AbortController();const stop=()=>timeout.abort();controller.signal.addEventListener("abort",stop,{once:true});
    const timer=setTimeout(stop,15000);
    const chapters=await scanDriveChapters(url,timeout.signal);
    clearTimeout(timer);controller.signal.removeEventListener("abort",stop);
    if(controller.signal.aborted)return;
    confirmed.set(item.id,mergeRecognizedCues(item,chapters));
    if(!item.intro&&!chapters.intro||item.creditsStart===undefined&&chapters.creditsStart===undefined){
     const signature=await scanEpisode({url},controller.signal);
     if(signature)signatures.set(item.id,signature);else unavailable++;
    }
   }
   if(controller.signal.aborted)return;
   // Compare neighboring episodes only, in bounded overlapping groups.
   const candidates=new Map<string,EpisodeCues>();
   for(let start=0;start<episodes.length;start+=10){
    const group=episodes.slice(Math.max(0,start-2),start+10).filter(e=>signatures.has(e.id));
    if(group.length<3)continue;
    const results=recognizeRepeatedSequences(group.map(e=>signatures.get(e.id)!));
    group.forEach((item,i)=>{if(!candidates.has(item.id))candidates.set(item.id,results[i])});
   }
   const found=episodes.flatMap(item=>{
    const merged=mergeRecognizedCues(confirmed.get(item.id)??item,candidates.get(item.id)??{});
    const cues:EpisodeCues={intro:item.intro===undefined?merged.intro:undefined,creditsStart:item.creditsStart===undefined?merged.creditsStart:undefined};
    return hasCues(cues)?[{item,cues,selected:false}]:[];
   });
   setRows(found);setStatus(`${found.length} episódio(s) com sugestões. ${unavailable} sem análise visual compatível. Revise antes de salvar.`);
  }catch(e){setStatus("Análise interrompida: "+String(e))}
  finally{if(task.current===controller){task.current=null;setScanning(false);if(controller.signal.aborted)setStatus("Análise cancelada. Nada foi salvo.")}}
 }
 return <section className="catalog-editor" aria-label="Analisar temporada do Drive">
  <h4>Aberturas e créditos da temporada</h4>
  <p>Analisa até 100 episódios, um arquivo por vez, usando somente leituras parciais. Sugestões visuais exigem sua revisão. Use apenas conteúdos autorizados.</p>
  <button type="button" data-focusable disabled={busy||scanning||!episodes.length||episodes.length>100} onClick={()=>void scan()}>Analisar temporada ({episodes.length})</button>
  {scanning&&<button type="button" data-focusable onClick={()=>task.current?.abort()}>Cancelar análise</button>}
  {status&&<p role="status">{status}</p>}
  {rows.map((row,i)=><label key={row.item.id}><input type="checkbox" checked={row.selected} disabled={busy||scanning} onChange={e=>setRows(previous=>previous.map((entry,j)=>i===j?{...entry,selected:e.target.checked}:entry))}/> E{row.item.episode} · {row.item.title} {row.cues.intro&&` · Abertura ${row.cues.intro.start.toFixed(1)}–${row.cues.intro.end.toFixed(1)} s`} {row.cues.creditsStart!==undefined&&` · Créditos ${row.cues.creditsStart.toFixed(1)} s`}</label>)}
  {!!rows.length&&<button type="button" data-focusable disabled={busy||scanning||!rows.some(r=>r.selected)} onClick={async()=>{try{await onSave(rows.filter(r=>r.selected));setRows([]);setStatus("Marcações selecionadas salvas.")}catch(e){setStatus(String(e))}}}>Salvar marcações revisadas</button>}
 </section>;
}
