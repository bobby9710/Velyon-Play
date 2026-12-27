export type SourcePreference = {urlKey:string;at:number};
const ttl=7*24*60*60*1000;
const key="velyon-live-source-preference-v1";
export const sourceKey=(value:string)=>{let a=2166136261;for(let i=0;i<value.length;i++){a^=value.charCodeAt(i);a=Math.imul(a,16777619)}return (a>>>0).toString(36)};
const read=():Record<string,SourcePreference>=>{try{const value=JSON.parse(localStorage.getItem(key)||"{}");return value&&typeof value==="object"&&!Array.isArray(value)?value:{}}catch{return {}}};
const write=(rows:Record<string,SourcePreference>)=>{try{localStorage.setItem(key,JSON.stringify(Object.fromEntries(Object.entries(rows).filter(([,v])=>v&&Number.isFinite(v.at)&&Date.now()-v.at<=ttl&&v.at<=Date.now()).sort((a,b)=>b[1].at-a[1].at).slice(0,256))))}catch{}};
export function rememberedLiveSource(id:string,urls:string[],now=Date.now()){
 const row=read()[id];if(!row||!Number.isFinite(row.at)||row.at>now||now-row.at>ttl)return undefined;
 return urls.find(url=>sourceKey(url)===row.urlKey);
}
export function rememberLiveSource(id:string,url:string){write({...read(),[id]:{urlKey:sourceKey(url),at:Date.now()}})}
export function forgetLiveSource(id:string,url?:string){const rows=read();if(!url||rows[id]?.urlKey===sourceKey(url)){delete rows[id];write(rows)}}
