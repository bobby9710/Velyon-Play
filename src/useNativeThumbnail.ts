import {useEffect,useState} from "react";
import {constrainedDevice} from "./performanceMode";
import {apiFetch,nativeAccountAvailable} from "./apiBase";

const production="https://velyon-play.vercel.app";
const thumbnailCache=new Map<string,{expires:number;job:Promise<Blob>;bytes:number}>();
function trimThumbnails(){
  const compact=constrainedDevice(),maxThumbnailBytes=(compact?4:12)*1024*1024,maxEntries=compact?8:24;
  let bytes=0;
  for(const value of thumbnailCache.values())bytes+=value.bytes;
  for(const [key,value] of thumbnailCache){
    if(bytes<=maxThumbnailBytes&&thumbnailCache.size<=maxEntries)break;
    thumbnailCache.delete(key);bytes-=value.bytes;
  }
}

// Never relay arbitrary remote URLs through the authenticated native bridge.
export function driveThumbnailURL(source:string|undefined) {
  if(!source)return undefined;
  try{
    const url=new URL(source,production);
    if(url.origin!==production||url.pathname!=="/api/acervo"||url.searchParams.get("thumbnail")!=="1"||
      !/^[\w-]{10,200}$/.test(url.searchParams.get("id")??"")||Array.from(url.searchParams.keys()).length!==2||url.hash)return undefined;
    return url.href;
  }catch{return undefined}
}

function retrieve(url:string){
  const now=Date.now();
  for(const [key,value] of thumbnailCache)if(value.expires<=now)thumbnailCache.delete(key);
  const hit=thumbnailCache.get(url);
  if(hit){thumbnailCache.delete(url);thumbnailCache.set(url,hit);return hit.job;}
  const job=apiFetch(url,{cache:"no-store",signal:AbortSignal.timeout(30000)}).then(async response=>{
    if(!response.ok||!/^image\/(jpeg|png|webp|gif)(?:;|$)/i.test(response.headers.get("content-type")??""))
      throw Error("Miniatura indisponível");
    const blob=await response.blob();
    if(!blob.size||blob.size>2*1024*1024)throw Error("Miniatura inválida");
    const entry=thumbnailCache.get(url);
    if(entry?.job===job){entry.bytes=blob.size;trimThumbnails()}
    return blob;
  }).catch(error=>{if(thumbnailCache.get(url)?.job===job)thumbnailCache.delete(url);throw error});
  // Bounded, in-memory only; no authenticated artwork is stored on disk.
  thumbnailCache.set(url,{expires:now+120000,job,bytes:0});
  trimThumbnails();
  return job;
}

// Native WebViews can block the direct cross-origin image even when the Drive
// endpoint is reachable. Fetch its bytes with the same authenticated API
// transport used by the catalog, then render a short-lived local object URL.
export function useNativeThumbnail(candidate:string|undefined){
  const url=nativeAccountAvailable()?driveThumbnailURL(candidate):undefined;
  const [result,setResult]=useState<{url:string;src:string}|null>(null);
  useEffect(()=>{
    if(!url)return;
    let active=true,objectURL:string|undefined;
    void retrieve(url).then(blob=>{
      if(!active)return;
      objectURL=URL.createObjectURL(blob);
      setResult({url,src:objectURL});
    }).catch(()=>{if(active)setResult({url,src:url})});
    return ()=>{active=false;if(objectURL)URL.revokeObjectURL(objectURL)};
  },[url]);
  const src=url ? result?.url===url?result.src:undefined : candidate;
  function tryDirect(){
    if(url&&src?.startsWith("blob:")){setResult({url,src:url});return true}
    return false;
  }
  return {src,tryDirect};
}
