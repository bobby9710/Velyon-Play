import type {AcousticScan} from "./acoustic";
export function scanAcoustic(url:string):Promise<AcousticScan|null>{
 return new Promise(resolve=>{
  let partial:AcousticScan|null=null;
  const w=new Worker(new URL("./acoustic.worker.ts",import.meta.url),{type:"module"});
  const finish=(r:AcousticScan|null)=>{clearTimeout(timer);w.terminate();resolve(r)};
  const timer=setTimeout(()=>finish(partial),180000);
  w.onmessage=e=>{if(e.data?.kind==="partial")partial=e.data.result;else finish(e.data?.result??partial)};
  w.onerror=()=>finish(partial);w.postMessage({url});
 });
}
