import { apiFetch } from "./apiBase.ts";
import { parseSharedCatalog, sharedCatalogMaxBytes, sharedCatalogSizeError, sharedCatalogUrl, type SharedCatalog } from "./sharedCatalog.ts";
import { catalogDelta, catalogDeltaLimit, catalogProtocolHeader, catalogProtocolVersion, type CatalogPage, type CatalogKind } from "./catalogProtocol.ts";
import {constrainedDevice} from "./performanceMode.ts";
type Options={kind?:CatalogKind;onCapabilities?:(supported:boolean,search:boolean)=>void;key?:string;signal?:AbortSignal;onPreview?:(catalog:SharedCatalog|null)=>void;cachePublic?:boolean};
type Loaded={catalog:SharedCatalog;modern:boolean};

// One validated public snapshot per origin/tab. Never render from storage
// before a matching live first page; private/admin and Kids opt out.
const cacheLimit=8*1024*1024,cacheTTL=120000;
let publicCache:{signature:string;catalog:SharedCatalog;expires:number}|undefined;
const cacheKey="velyon-public-catalog-v2";
const diskLimit=3*1024*1024;
function readSessionCache(signature:string){
  try{
    const raw=sessionStorage.getItem(cacheKey);
    if(!raw||raw.length>diskLimit)return undefined;
    const cached=JSON.parse(raw);
    if(typeof cached.signature!=="string"||cached.expires<=Date.now()||cached.catalog?.driveEdits!==undefined){sessionStorage.removeItem(cacheKey);return undefined;}
    if(cached.signature!==signature)return undefined;
    return {...cached,catalog:parseSharedCatalog(cached.catalog)} as typeof publicCache;
  }catch{return undefined}
}
export function invalidateCatalogCache(){publicCache=undefined;try{sessionStorage.removeItem(cacheKey)}catch{}}
function cacheSnapshot(signature:string,catalog:SharedCatalog,cacheBytes:number){
  const entry={signature,catalog,expires:Date.now()+cacheTTL};
  if(!constrainedDevice())publicCache=entry;
  if(cacheBytes>diskLimit)return;
  try{
    const raw=JSON.stringify(entry);
    if(new TextEncoder().encode(raw).byteLength<=diskLimit)sessionStorage.setItem(cacheKey,raw);
  }catch{}
}
class RequestError extends Error {
  status:number;
  constructor(status:number,message:string){super(message);this.status=status}
}
async function request(options:Options, cursor?:string, body?:unknown){
  const query=new URLSearchParams();
  if(cursor)query.set("cursor",cursor);
  if(options.kind)query.set("kind",options.kind);
  const response=await apiFetch(sharedCatalogUrl+(query.toString()?"?"+query.toString():""),{
    signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(25000)]):AbortSignal.timeout(25000),cache:"no-store",
    headers:{[catalogProtocolHeader]:catalogProtocolVersion,...(options.key&&{Authorization:"Bearer "+options.key}),
      ...(body!==undefined&&{"Content-Type":"application/json"})},
    ...(body!==undefined&&{method:"POST",body:JSON.stringify(body)}),
  }).catch(error=>{
    if(options.signal?.aborted)throw error;
    throw new Error("Não foi possível acessar o catálogo. Verifique a conexão.");
  });
  if(response.redirected)throw Error("A Vercel redirecionou a solicitação. Reabra a prévia com sua sessão ativa.");
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw new RequestError(response.status,data?.error||"A API do catálogo retornou uma resposta inesperada (HTTP "+response.status+").");
  return data;
}

async function loadOnce(options:Options):Promise<Loaded>{
  const first=await request(options);
  // Old servers and unmigrated environments ignore the negotiation header.
  if(first.format!==2){options.onCapabilities?.(false,false);if(options.cachePublic)invalidateCatalogCache();return {catalog:parseSharedCatalog(first),modern:false};}
  const base=first as CatalogPage;
  options.onCapabilities?.(base.scopedQueries===true,base.searchQueries===true);
  if((base.scopedQueries&&base.kind!==options.kind)||(base.kind!==undefined&&base.kind!==options.kind))throw Error("Categoria do catálogo inválida.");
  const cacheable=!!options.cachePublic&&!options.key&&base.driveEdits===undefined;
  const signature=cacheable?JSON.stringify([options.kind??null,base]):"";
  let cacheBytes=cacheable?new TextEncoder().encode(signature).byteLength:Infinity;
  const cached=cacheable?(publicCache??readSessionCache(signature)):undefined;
  if(cached?.signature===signature&&cached.expires>Date.now()){
    return {catalog:cached.catalog,modern:true};
  }
  if(cacheable)invalidateCatalogCache();
  // A validated first-page preview is for adult home browsing only; never
  // expose incomplete Drive edits, Kids approval lists or admin revisions.
  if(options.onPreview&&!options.key){
    const preview=parseSharedCatalog({version:1,revision:base.revision,...base.settings,items:base.items});
    options.onPreview(preview);
  }
  const items=[...base.items];
  const driveEdits=base.driveEdits===undefined?undefined:[...base.driveEdits];
  let cursor=base.nextCursor;
  const seen=new Set<string>();
  while(cursor!==null){
    if(typeof cursor!=="string"||seen.has(cursor)||seen.size>=20000)throw Error("Paginação do catálogo inválida.");
    seen.add(cursor);
    const page:CatalogPage=await request(options,cursor);
    if(page.format!==2||page.revision!==base.revision||page.kind!==base.kind||page.scopedQueries!==base.scopedQueries||page.searchQueries!==base.searchQueries||
      JSON.stringify(page.settings)!==JSON.stringify(base.settings)||
      (page.driveEdits===undefined)!==(driveEdits===undefined))throw new RequestError(409,"O catálogo mudou durante o carregamento.");
    if(cacheBytes<=cacheLimit)cacheBytes+=new TextEncoder().encode(JSON.stringify(page)).byteLength;
    for(const item of page.items)items.push(item);
    for(const edit of page.driveEdits??[])driveEdits!.push(edit);
    if(items.length>10000||(driveEdits?.length??0)>10000)throw Error("Catálogo inválido.");
    cursor=page.nextCursor;
  }
  if(base.kind&&items.some(item=>base.kind==="episodic"?!["Série","Anime"].includes(item.kind):item.kind!==base.kind))throw Error("Categoria do catálogo inválida.");
  const catalog=parseSharedCatalog({version:1,revision:base.revision,...base.settings,items,
    ...(driveEdits!==undefined&&{driveEdits})});
  // Bound retained memory: larger catalogues still load progressively but
  // are not retained by the runtime cache after the consuming screen unmounts.
  if(cacheable&&cacheBytes<=cacheLimit&&!options.signal?.aborted)
    cacheSnapshot(signature,catalog,cacheBytes);
  return {modern:true,catalog};
}
export async function loadSharedCatalog(options:Options={}):Promise<Loaded>{
  // Never combine pages from different revisions. Restart once on a conflict.
  try{return await loadOnce(options)}catch(error){
    if(error instanceof RequestError&&error.status===409&&!options.signal?.aborted){options.onPreview?.(null);invalidateCatalogCache();return loadOnce(options);}
    throw error;
  }
}
export async function saveSharedCatalog(options:Options,before:SharedCatalog,next:SharedCatalog,modern:boolean):Promise<SharedCatalog>{
  if(options.kind)throw Error("Uma consulta por categoria não pode publicar alterações.");
  const body=modern?catalogDelta(before,next):next;
  if(new TextEncoder().encode(JSON.stringify(body)).byteLength>sharedCatalogMaxBytes)
    throw Error(modern?catalogDeltaLimit:sharedCatalogSizeError);
  const result=await request(options,undefined,body);
  invalidateCatalogCache();
  if(!modern)return parseSharedCatalog(result);
  if(result.format!==2||result.revision!==before.revision+1)throw Error("Resposta de publicação inesperada. Atualize a lista antes de tentar novamente.");
  return {...next,revision:result.revision};
}
