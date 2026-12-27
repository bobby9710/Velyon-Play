import type {EpisodeSignature} from "./episodeRecognition";
/** One worker/decoder at a time; bounded duration and byte-range network reads, no retained media. */
export function scanEpisode(file:File|{url:string},signal?:AbortSignal,timeoutMs?:number):Promise<EpisodeSignature|null>{
 return new Promise(resolve=>{
  let partial:EpisodeSignature|null=null;
  let worker:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  const done=(value:EpisodeSignature|null)=>{clearTimeout(timer);worker?.terminate();signal?.removeEventListener("abort",abort);resolve(value)};
  const abort=()=>done(null);
  if(signal?.aborted)return abort();
  signal?.addEventListener("abort",abort,{once:true});
  try{worker=new Worker(new URL("./episodeScan.worker.ts",import.meta.url),{type:"module"});
   worker.onmessage=e=>{if(e.data?.kind==="partial")partial=e.data.signature;else done(e.data?.kind==="done"?e.data.signature:e.data??partial)};worker.onerror=()=>done(partial);
   timer=setTimeout(()=>done(partial),file instanceof Blob?20000:Math.min(180000,Math.max(10000,timeoutMs??90000)));worker.postMessage(file);
  }catch{done(null)}
 });
}
