// Official IPTV-org metadata: exact channel/feed match, current branding and
// image dimensions. Only the fixed public metadata endpoint is fetched server-side.
const endpoint="https://iptv-org.github.io/api/logos.json";
const TTL=6*60*60*1000;
export type LogoRow={channel:string;feed?:string|null;in_use?:boolean;width?:number;height?:number;format?:string;url:string};
export const channelLogoId=(value:unknown):string|undefined=>typeof value==="string"&&/^[a-zA-Z0-9_.-]{1,100}(?:@[a-zA-Z0-9_.-]{1,40})?$/.test(value)?value.toLowerCase():undefined;
const safeUrl=(value:unknown):value is string=>typeof value==="string"&&value.length<=1500&&/^https:\/\/[^\s]+$/i.test(value);
type Index=Map<string,LogoRow[]>;
export function indexLogos(raw:unknown):Index{
 const index:Index=new Map();
 if(!Array.isArray(raw))return index;
 for(const row of raw){
  if(!row||!channelLogoId(row.channel)||!safeUrl(row.url)||row.in_use===false||(row.feed!=null&&typeof row.feed!=="string")||!["SVG","PNG","JPEG","WEBP","AVIF"].includes(String(row.format).toUpperCase()))continue;
  const key=String(row.channel).toLowerCase();
  const list=index.get(key)??[];
  list.push(row);index.set(key,list);
 }
 return index;
}
export function logoCandidates(index:Index,id:string):string[]{
 const [channel,feed]=id.toLowerCase().split("@");
 const candidates=(index.get(channel)??[]).filter(r=>!r.feed||!!feed&&r.feed.toLowerCase()===feed);
 const score=(r:LogoRow)=>{
  const side=Math.max(Number(r.width)||0,Number(r.height)||0);
  // Prefer an exact feed, SVG and sharp bitmaps near 512px (not huge artwork).
  return (r.feed?10000:0)+(String(r.format).toUpperCase()==="SVG"?2000:0)+(side>=256?1000:0)-Math.min(512,Math.abs(side-512));
 };
 return [...new Set(candidates.sort((a,b)=>score(b)-score(a)).map(r=>r.url))].slice(0,2);
}
let cached:{index:Index;until:number}|undefined;
let pending:Promise<Index>|undefined;
async function loadIndex(){
 if(cached&&cached.until>Date.now())return cached.index;
 pending??=(async()=>{
  const response=await fetch(endpoint,{signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error("Logos indisponíveis");
  const text=await response.text();
  if(text.length>25_000_000)throw Error("Metadados muito grandes");
  const index=indexLogos(JSON.parse(text));
  if(!index.size)throw Error("Metadados inválidos");
  cached={index,until:Date.now()+TTL};return index;
 })().finally(()=>{pending=undefined});
 try{return await pending}catch(cause){if(cached)return cached.index;throw cause}
}
export default async function channelLogos(req:any,res:any){
 if(req.method!=="GET")return res.status(405).end();
 const raw=typeof req.query.ids==="string"?req.query.ids:"";
 if(raw.length>5500)return res.status(400).json({error:"Lista inválida"});
 const ids=[...new Set(raw.split(",").map(channelLogoId).filter((id):id is string=>!!id))];
 if(!ids.length||ids.length>48)return res.status(400).json({error:"Lista inválida"});
 try{
  const data=await loadIndex();
  res.setHeader("Cache-Control","public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400");
  return res.json({logos:Object.fromEntries(ids.map(id=>[id,logoCandidates(data,id)]))});
 }catch{return res.status(503).json({error:"Logotipos indisponíveis"})}
}
