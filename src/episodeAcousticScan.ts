import type {AcousticScan} from "./episodeAcoustic";
/** Bounded secondary analysis; no PCM or media is retained. */
export function scanEpisodeAcoustic(url:string,signal?:AbortSignal):Promise<AcousticScan|null>{
 return new Promise(resolve=>{
  let partial:AcousticScan|null=null,w:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  let finished=false;
  const finish=(r:AcousticScan|null)=>{if(finished)return;finished=true;clearTimeout(timer);w?.terminate();signal?.removeEventListener("abort",abort);resolve(r)};
  const abort=()=>finish(null);
  if(signal?.aborted)return abort();
  signal?.addEventListener("abort",abort,{once:true});
  try{
   w=new Worker(new URL("./episodeAcoustic.worker.ts",import.meta.url),{type:"module"});
   timer=setTimeout(()=>finish(partial),120000);
   w.onmessage=e=>{if(e.data?.kind==="partial")partial=e.data.result;else finish(e.data?.result??partial)};
   w.onerror=()=>finish(partial);w.postMessage({url});
  }catch{finish(null)}
 });
}
