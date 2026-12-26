// Only existing Velyon acervo endpoints, with bounded byte-range reads.
// Reject full responses; never download an entire file as a fallback.
export function driveEpisodeUrl(value:string,origin:string){
 const url=new URL(value,origin);
 if(url.origin!==origin||url.hash||url.username||url.password)throw Error("Fonte não autorizada.");
 if(url.pathname==="/api/acervo"&&url.searchParams.size===1&&url.searchParams.get("id"))return url.href;
 if(/^\/api\/drive\/video\/[^/]+$/.test(url.pathname)&&!url.search)return url.href;
 throw Error("Fonte não autorizada.");
}
export function createDriveRange(value:string,origin:string,signal:AbortSignal,budget=128*1024*1024,request:typeof fetch=fetch){
 const url=driveEpisodeUrl(value,origin);
 let size=0,used=0,calls=0;
 async function range(start:number,end:number){
  if(signal.aborted||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end-start>16*1024*1024||++calls>512||(used+=end-start)>budget)throw Error("Limite de análise.");
  const response=await request(url,{headers:{Range:`bytes=${start}-${end-1}`},credentials:"same-origin",redirect:"error",signal,cache:"no-store"});
  const match=response.headers.get("content-range")?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
  const total=Number(match?.[3]);
  if(response.status!==206||!match||Number(match[1])!==start||Number(match[2])!==end-1||!Number.isSafeInteger(total)||total<end||(size&&size!==total)){
   await response.body?.cancel();throw Error("Acervo sem leitura parcial compatível.");
  }
  size=total;
  const reader=response.body?.getReader();if(!reader)throw Error("Resposta sem dados.");
  const data=new Uint8Array(end-start);let offset=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>data.length)throw Error("Resposta excedeu o intervalo.");data.set(value,offset);offset+=value.length;}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
  if(offset!==data.length)throw Error("Resposta incompleta.");
  return data;
 }
 return {getSize:async()=>{if(!size)await range(0,1);return size},read:range};
}
