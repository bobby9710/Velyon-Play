import type {EpisodeSignature} from "./episodeRecognition";
/** One worker/decoder at a time; bounded duration, no network and no retained media. */
export function scanEpisode(file:File|{url:string},signal?:AbortSignal):Promise<EpisodeSignature|null>{
 return new Promise(resolve=>{
  let worker:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  const done=(value:EpisodeSignature|null)=>{clearTimeout(timer);worker?.terminate();signal?.removeEventListener("abort",abort);resolve(value)};
  const abort=()=>done(null);
  if(signal?.aborted)return abort();
  signal?.addEventListener("abort",abort,{once:true});
  try{worker=new Worker(new URL("./episodeScan.worker.ts",import.meta.url),{type:"module"});
   worker.onmessage=e=>done(e.data);worker.onerror=()=>done(null);
   timer=setTimeout(()=>done(null),file instanceof Blob?20000:60000);worker.postMessage(file);
  }catch{done(null)}
 });
}
