import { apiFetch } from "./apiBase.ts";
import { parseSharedCatalog, sharedCatalogMaxBytes, sharedCatalogSizeError, sharedCatalogUrl, type SharedCatalog } from "./sharedCatalog.ts";
import { catalogDelta, catalogDeltaLimit, catalogProtocolHeader, catalogProtocolVersion, type CatalogPage } from "./catalogProtocol.ts";
type Options={key?:string;signal?:AbortSignal};
type Loaded={catalog:SharedCatalog;modern:boolean};

class RequestError extends Error {
  status:number;
  constructor(status:number,message:string){super(message);this.status=status}
}
async function request(options:Options, cursor?:string, body?:unknown){
  const response=await apiFetch(sharedCatalogUrl+(cursor?"?cursor="+encodeURIComponent(cursor):""),{
    signal:options.signal,cache:"no-store",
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
  if(first.format!==2)return {catalog:parseSharedCatalog(first),modern:false};
  const base=first as CatalogPage;
  const items=[...base.items];
  const driveEdits=base.driveEdits===undefined?undefined:[...base.driveEdits];
  let cursor=base.nextCursor;
  const seen=new Set<string>();
  while(cursor!==null){
    if(typeof cursor!=="string"||seen.has(cursor)||seen.size>=20000)throw Error("Paginação do catálogo inválida.");
    seen.add(cursor);
    const page:CatalogPage=await request(options,cursor);
    if(page.format!==2||page.revision!==base.revision||
      JSON.stringify(page.settings)!==JSON.stringify(base.settings)||
      (page.driveEdits===undefined)!==(driveEdits===undefined))throw new RequestError(409,"O catálogo mudou durante o carregamento.");
    for(const item of page.items)items.push(item);
    for(const edit of page.driveEdits??[])driveEdits!.push(edit);
    if(items.length>10000||(driveEdits?.length??0)>10000)throw Error("Catálogo inválido.");
    cursor=page.nextCursor;
  }
  return {modern:true,catalog:parseSharedCatalog({version:1,revision:base.revision,...base.settings,items,
    ...(driveEdits!==undefined&&{driveEdits})})};
}
export async function loadSharedCatalog(options:Options={}):Promise<Loaded>{
  // Never combine pages from different revisions. Restart once on a conflict.
  try{return await loadOnce(options)}catch(error){
    if(error instanceof RequestError&&error.status===409&&!options.signal?.aborted)return loadOnce(options);
    throw error;
  }
}
export async function saveSharedCatalog(options:Options,before:SharedCatalog,next:SharedCatalog,modern:boolean):Promise<SharedCatalog>{
  const body=modern?catalogDelta(before,next):next;
  if(new TextEncoder().encode(JSON.stringify(body)).byteLength>sharedCatalogMaxBytes)
    throw Error(modern?catalogDeltaLimit:sharedCatalogSizeError);
  const result=await request(options,undefined,body);
  if(!modern)return parseSharedCatalog(result);
  if(result.format!==2||result.revision!==before.revision+1)throw Error("Resposta de publicação inesperada. Atualize a lista antes de tentar novamente.");
  return {...next,revision:result.revision};
}
