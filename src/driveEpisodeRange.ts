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

/** A remote MP4 decoder often asks for thousands of small adjacent packet reads.
 * Coalesce them into bounded, aligned pages. The underlying strict Range reader
 * still owns all network validation and the total transfer budget.
 */
export function createBufferedDriveRange(value:string,origin:string,signal:AbortSignal,budget=128*1024*1024,request:typeof fetch=fetch,blockSize=4*1024*1024,maxBlocks=4){
 if(!Number.isSafeInteger(blockSize)||blockSize<1||blockSize>4*1024*1024||!Number.isSafeInteger(maxBlocks)||maxBlocks<1||maxBlocks>4)throw Error("Cache de análise inválido.");
 const source=createDriveRange(value,origin,signal,budget,request);
 let pendingSize:Promise<number>|undefined;
 const getSize=()=>pendingSize??=source.getSize();
 const pages=new Map<number,Promise<Uint8Array>>();
 function page(start:number,size:number){
  let bytes=pages.get(start);
  if(bytes){pages.delete(start);pages.set(start,bytes);return bytes}
  bytes=source.read(start,Math.min(size,start+blockSize));
  pages.set(start,bytes);
  while(pages.size>maxBlocks)pages.delete(pages.keys().next().value!);
  const current=bytes;
  void bytes.catch(()=>{if(pages.get(start)===current)pages.delete(start)});
  return bytes;
 }
 async function read(start:number,end:number){
  if(signal.aborted||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end-start>16*1024*1024)throw Error("Limite de análise.");
  const size=await getSize();
  if(end>size||signal.aborted)throw Error("Limite de análise.");
  const result=new Uint8Array(end-start);
  for(let offset=start;offset<end;){
   if(signal.aborted)throw Error("Análise cancelada.");
   const base=Math.floor(offset/blockSize)*blockSize;
   const bytes=await page(base,size);
   if(signal.aborted)throw Error("Análise cancelada.");
   const next=Math.min(end,base+bytes.length);
   result.set(bytes.subarray(offset-base,next-base),offset-start);
   offset=next;
  }
  return result;
 }
 return {getSize,read};
}
