import {conversionFolder,smartMp4Limit} from "./mkvDiskStorage";
export {smartMkvLimit} from "./mkvDiskStorage";
const pending=new WeakMap<File,string>();
export async function releaseConvertedFile(file?:File){
  const name=file&&pending.get(file);
  if(!file||!name)return;
  pending.delete(file);
  try{await (await conversionFolder()).removeEntry(name)}catch{/* A closed or cleared browser may have removed it already. */}
}
export async function convertMkvOnDisk(file:File,progress:(n:number)=>void):Promise<File>{
  const folder=await conversionFolder();
  const name=crypto.randomUUID()+".mp4";
  // Clear only abandoned converter output, never unrelated user files.
  try{
    const entries=folder as FileSystemDirectoryHandle&{values():AsyncIterable<FileSystemHandle>};
    for await(const entry of entries.values()){
      if(entry.kind!=="file"||!/^[-a-f0-9]{36}\.mp4$/.test(entry.name))continue;
      const old=await (entry as FileSystemFileHandle).getFile();
      if(Date.now()-old.lastModified>48*60*60*1000)await folder.removeEntry(entry.name).catch(()=>{});
    }
  }catch{/* OPFS enumeration may be unsupported on older WebViews. */}
  // No full-file memory buffers; the worker reads Blob slices and writes chunks to OPFS.
  const worker=new Worker(new URL("./mkvDisk.worker.ts",import.meta.url),{type:"module"});
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    await new Promise<void>((resolve,reject)=>{
      const watchdog=()=>{clearTimeout(timer);timer=setTimeout(()=>reject(Error("Conversão sem progresso. Tente novamente com o Velyon aberto.")),5*60*1000)};
      watchdog();
      worker.onmessage=({data})=>{
        watchdog();
        if(data.type==="progress")progress(Math.min(99,Math.max(0,data.value)));
        else if(data.type==="done")resolve();
        else if(data.type==="error")reject(Error(data.message));
      };
      worker.onerror=()=>reject(Error("O conversor foi interrompido pelo navegador."));
      worker.onmessageerror=()=>reject(Error("Não foi possível receber o resultado da conversão."));
      worker.postMessage({file,name});
    });
    const result=await (await folder.getFileHandle(name)).getFile();
    if(!result.size||result.size>smartMp4Limit)throw Error("O resultado excede 5 GiB, limite atual de envio.");
    // File wrapping an OPFS-backed Blob does not read it into JS memory.
    const output=new File([result],file.name.replace(/\.mkv$/i,".mp4"),{type:"video/mp4",lastModified:file.lastModified});
    pending.set(output,name);progress(100);return output;
  }catch(e){worker.terminate();try{await folder.removeEntry(name)}catch{}throw e}
  finally{clearTimeout(timer);worker.terminate()}
}
