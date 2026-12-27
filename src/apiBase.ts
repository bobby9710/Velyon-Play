import { Capacitor, registerPlugin } from "@capacitor/core";

const productionApi = "https://velyon-play.vercel.app";
const nativeApi = registerPlugin<{
  request(options:{path:string;method:string;headers:Record<string,string>;body:string}):
    Promise<{status:number;headers:Record<string,string>;body:string}>;
}>("VelyonApi");
export const nativeAccountAvailable = () =>
  Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("VelyonApi");

export function apiUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path;
  const route = path.startsWith("/") ? path : "/" + path;
  return Capacitor.getPlatform() === "android" ? new URL(route, productionApi).href : route;
}

function encode(bytes:Uint8Array) {
  let binary="";
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}

async function nativeFetch(url:URL, options:RequestInit={}) {
  const signal=options.signal;
  if(signal?.aborted)throw signal.reason;
  const headers=Object.fromEntries(new Headers(options.headers));
  const bytes=options.body==null?new Uint8Array():new Uint8Array(await new Response(options.body).arrayBuffer());
  if(signal?.aborted)throw signal.reason;
  const task=nativeApi.request({path:url.pathname+url.search,method:(options.method??"GET").toUpperCase(),headers,body:encode(bytes)});
  let onAbort:()=>void=()=>{};
  try {
    const result=await (signal?Promise.race([task,new Promise<never>((_,reject)=>{
      onAbort=()=>reject(signal.reason);
      signal.addEventListener("abort",onAbort,{once:true});
      if(signal.aborted)onAbort();
    })]):task);
    const body=[204,205,304].includes(result.status)?null:Uint8Array.from(atob(result.body),c=>c.charCodeAt(0));
    return new Response(body,{status:result.status,headers:result.headers});
  } finally {signal?.removeEventListener("abort",onAbort)}
}

export function apiFetch(path: string, options?: RequestInit) {
  const url=apiUrl(path);
  if(nativeAccountAvailable()){
    const target=new URL(url,location.href);
    if(target.origin===productionApi && /^\/api\/[a-zA-Z0-9-]+$/.test(target.pathname))return nativeFetch(target,options);
  }
  return fetch(url, Capacitor.getPlatform() === "android"
    ? { ...options, credentials: "include" }
    : options);
}
