import {titleKey} from "./community-title.ts";
import {httpsUrl} from "../src/catalogValidation.ts";
import {metadataProviders,type MetadataProvider} from "../src/metadataSources.ts";

export type MediaType="movie"|"tv";
type SearchProvider=Exclude<MetadataProvider,"Fanart.tv">;
export type Match={provider:SearchProvider;id:string|number;title:string;year:string;aliases?:string[];description?:string;image?:string;backdrop?:string;genre?:string;duration?:number;trailerId?:string;anime?:boolean;imdb?:string;tvdb?:string;tmdb?:string;episodeTitle?:string;episodeDescription?:string;metadataSources?:MetadataProvider[]};
export type Art={image?:string;backdrop?:string;logo?:string};
type Fetcher=typeof fetch;
const liveFetchers=new WeakSet<Fetcher>();
const live=(f:Fetcher)=>f===fetch||liveFetchers.has(f);
function bounded(f:Fetcher,ms=12500):Fetcher{
  const deadline=AbortSignal.timeout(ms);
  const wrapped:Fetcher=(url,options={})=>f(url,{...options,signal:options.signal?AbortSignal.any([deadline,options.signal]):deadline});
  if(live(f))liveFetchers.add(wrapped);
  return wrapped;
}
const keys:Record<MetadataProvider,string>={TMDB:"TMDB_READ_TOKEN",TheTVDB:"TVDB_API_KEY",TVmaze:"","OMDb":"OMDB_API_KEY","Fanart.tv":"FANART_API_KEY"};
export const configured=(p:MetadataProvider)=>p==="TVmaze"||!!process.env[keys[p]]?.trim();
const string=(v:unknown,max=250)=>typeof v==="string"?v.trim().slice(0,max):"";
const year=(v:unknown)=>String(v??"").match(/^(?:18[89]\d|19\d\d|20\d\d|2100)/)?.[0]||"";
const positive=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)&&n>0&&n<=1440?n:undefined};
const id=(v:unknown)=>/^\d{1,10}$/.test(String(v??""))?String(v):undefined;
const imdb=(v:unknown)=>/^tt\d{5,12}$/.test(String(v??""))?String(v):undefined;
const image=(v:unknown)=>typeof v==="string"&&v.length<=2048?httpsUrl(v):undefined;
const tmdbImage=(v:unknown,size="w780")=>typeof v==="string"&&/^\/[\w.-]+$/.test(v)?"https://image.tmdb.org/t/p/"+size+v:undefined;
const text=(v:unknown)=>string(v,8000).replace(/<[^>]*>/g," ").replace(/&(?:amp|quot|apos|lt|gt|nbsp|#39);/g,x=>({"&amp;":"&","&quot;":'"',"&apos;":"'","&#39;":"'","&lt;":"<","&gt;":">","&nbsp;":" "}[x]||" ")).replace(/\s+/g," ").trim().slice(0,4000);
const genres:Record<string,string>={"28":"Ação","12":"Aventura","16":"Animação","35":"Comédia","80":"Crime","99":"Documentário","18":"Drama","10751":"Família","14":"Fantasia","27":"Terror","10402":"Musical","9648":"Mistério","10749":"Romance","878":"Ficção científica","53":"Suspense","10759":"Ação","10765":"Fantasia",action:"Ação",adventure:"Aventura",animation:"Animação",anime:"Animação",comedy:"Comédia",crime:"Crime",documentary:"Documentário",drama:"Drama",family:"Família",fantasy:"Fantasia",horror:"Terror",music:"Musical",musical:"Musical",mystery:"Mistério",romance:"Romance","science-fiction":"Ficção científica","sci-fi":"Ficção científica",thriller:"Suspense"};
const genre=(value:unknown)=>genres[String(value??"").toLowerCase()]||string(value,100);
export class ProviderError extends Error{status:number;constructor(status:number){super(status===401||status===403?"Chave ou autorização recusada":status===429?"Limite temporário de consultas":status===404?"Não encontrado":"Serviço indisponível");this.status=status}}
async function json(fetcher:Fetcher,url:string,options:RequestInit={}):Promise<any>{
  const r=await fetcher(url,{...options,redirect:"error",signal:AbortSignal.timeout(3400)});
  if(!r.ok)throw new ProviderError(r.status);
  return r.json();
}
const query=(base:string,params:Record<string,string>)=>base+"?"+new URLSearchParams(params);
const tmdb=(fetcher:Fetcher,path:string,params:Record<string,string>={})=>json(fetcher,query("https://api.themoviedb.org/3/"+path,{language:"pt-BR",...params}),{headers:{Authorization:"Bearer "+process.env.TMDB_READ_TOKEN}});
let tvdbToken:{key:string;token:string;expires:number}|undefined;
let tvdbPending:Promise<string>|undefined;
async function tvdbAuth(fetcher:Fetcher){
  const key=process.env.TVDB_API_KEY?.trim()||"",pin=process.env.TVDB_PIN?.trim()||"";
  if(!key)throw new ProviderError(401);
  const cacheKey=key+"\0"+pin;
  if(live(fetcher)&&tvdbToken?.key===cacheKey&&tvdbToken.expires>Date.now())return tvdbToken.token;
  if(live(fetcher)&&tvdbPending)return tvdbPending;
  const login=async()=>{
    const data=await json(fetcher,"https://api4.thetvdb.com/v4/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({apikey:key,...(pin?{pin}:{})})});
    if(typeof data.data?.token!=="string"||!data.data.token)throw new ProviderError(401);
    if(live(fetcher))tvdbToken={key:cacheKey,token:data.data.token,expires:Date.now()+20*86400000};
    return data.data.token as string;
  };
  if(!live(fetcher))return login();
  tvdbPending=login().finally(()=>{tvdbPending=undefined});
  return tvdbPending;
}
async function tvdb(fetcher:Fetcher,path:string,params:Record<string,string>={}){
  const token=await tvdbAuth(fetcher);
  try{return (await json(fetcher,query("https://api4.thetvdb.com/v4/"+path,params),{headers:{Authorization:"Bearer "+token}})).data}
  catch(e){if(e instanceof ProviderError&&e.status===401)tvdbToken=undefined;throw e}
}
async function omdb(fetcher:Fetcher,params:Record<string,string>){
  const result=await json(fetcher,query("https://www.omdbapi.com/",{apikey:process.env.OMDB_API_KEY||"",...params}));
  if(result.Response==="False"){
    if(/not found|too many results|incorrect imdb/i.test(result.Error||""))return {};
    throw new ProviderError(/limit/i.test(result.Error||"")?429:/api key/i.test(result.Error||"")?401:502);
  }
  return result;
}
const maze=(fetcher:Fetcher,path:string,params:Record<string,string>={})=>json(fetcher,query("https://api.tvmaze.com/"+path,params));
function tmdbMatch(v:any,type:MediaType):Match|undefined{
  const title=string(v.title||v.name);if(!title||v.adult)return;
  return {provider:"TMDB",id:Number(v.id)||0,title,year:year(v.release_date||v.first_air_date),aliases:[string(v.original_title||v.original_name)].filter(Boolean),description:text(v.overview),image:tmdbImage(v.poster_path),backdrop:tmdbImage(v.backdrop_path,"w1280"),genre:genre(v.genre_ids?.[0]??v.genres?.[0]?.id),duration:positive(v.runtime),trailerId:v.videos?.results?.find((x:any)=>x.official&&x.type==="Trailer"&&x.site==="YouTube"&&/^[\w-]{11}$/.test(x.key))?.key,anime:type==="tv"&&v.origin_country?.includes("JP")&&(v.genre_ids?.includes(16)||v.genres?.some((g:any)=>g.id===16)),tmdb:id(v.id),imdb:imdb(v.external_ids?.imdb_id||v.imdb_id),tvdb:id(v.external_ids?.tvdb_id)};
}
function tvdbMatch(v:any):Match|undefined{
  const record=id(v.tvdb_id||v.id),title=string(v.translations?.por||v.name);if(!record||!title||v.isAdult===true)return;
  const remote=Array.isArray(v.remoteIds)?v.remoteIds:Array.isArray(v.remote_ids)?v.remote_ids:[];
  return {provider:"TheTVDB",id:record,title,year:year(v.year||v.first_air_time||v.firstAired),aliases:[string(v.name),string(v.original_name),...(Array.isArray(v.aliases)?v.aliases.map((a:any)=>string(typeof a==="string"?a:a.name)):[])].filter(Boolean),description:text(v.overviews?.por||v.overview||v.overviews?.eng),image:image(v.image_url||v.image),genre:genre(v.genres?.[0]?.name||v.genres?.[0]),duration:positive(v.runtime||v.averageRuntime),tvdb:record,imdb:imdb(remote.find((x:any)=>imdb(x.id))?.id)};
}
function mazeMatch(v:any):Match|undefined{
  const title=string(v.name),record=id(v.id);if(!title||!record)return;
  return {provider:"TVmaze",id:record,title,year:year(v.premiered),description:text(v.summary),image:image(v.image?.original||v.image?.medium),genre:genre(v.genres?.[0]),duration:positive(v.averageRuntime||v.runtime),imdb:imdb(v.externals?.imdb),tvdb:id(v.externals?.thetvdb),anime:v.type==="Animation"&&v.language==="Japanese"};
}
function omdbMatch(v:any):Match|undefined{
  const title=string(v.Title),record=imdb(v.imdbID);if(!title||!record)return;
  return {provider:"OMDb",id:record,title,year:year(v.Year),description:v.Plot==="N/A"?"":text(v.Plot),image:image(v.Poster),genre:v.Genre==="N/A"?"":genre(v.Genre?.split(",")[0]),duration:positive(parseInt(v.Runtime)),imdb:record};
}
const list=(v:unknown):any[]=>Array.isArray(v)?v:[];
const compact=(v:(Match|undefined)[])=>v.filter((x):x is Match=>!!x).slice(0,12);
const providers:SearchProvider[]=["TMDB","TheTVDB","TVmaze","OMDb"];
async function searchUncached(p:SearchProvider,type:MediaType,title:string,fetcher:Fetcher):Promise<Match[]>{
  if(!configured(p)||p==="TVmaze"&&type!=="tv")return [];
  if(p==="TMDB")return compact(list((await tmdb(fetcher,"search/"+type,{query:title,include_adult:"false"})).results).map(v=>tmdbMatch(v,type)));
  if(p==="TheTVDB")return compact(list(await tvdb(fetcher,"search",{query:title,type:type==="tv"?"series":"movie",limit:"12",language:"por"})).map(tvdbMatch));
  if(p==="TVmaze")return compact(list(await maze(fetcher,"search/shows",{q:title})).map(v=>mazeMatch(v.show)));
  return compact(list((await omdb(fetcher,{s:title,type:type==="tv"?"series":"movie"})).Search).map(omdbMatch));
}
const searchCache=new Map<string,{expires:number;rows:Match[]}>();
export async function searchProvider(p:SearchProvider,type:MediaType,title:string,fetcher:Fetcher=fetch,fresh=false):Promise<Match[]>{
  const key=[p,type,titleKey(title)].join(":");
  const saved=searchCache.get(key);
  if(!fresh&&live(fetcher)&&saved&&saved.expires>Date.now())return structuredClone(saved.rows);
  const rows=await searchUncached(p,type,title,fetcher);
  if(live(fetcher)){
    if(searchCache.size>=250)searchCache.delete(searchCache.keys().next().value!);
    searchCache.set(key,{expires:Date.now()+10*60000,rows:structuredClone(rows)});
  }
  return rows;
}
export function exactMatch(rows:Match[],title:string,requestedYear=""){
  const exact=rows.filter(v=>[v.title,...v.aliases||[]].some(t=>titleKey(t)===titleKey(title)));
  const matches=requestedYear?exact.filter(v=>v.year===requestedYear):exact;
  return matches.length===1?matches[0]:undefined;
}
function compatible(a:Match,b:Match){
  if(a.provider===b.provider)return String(a.id)===String(b.id);
  if(a.imdb&&b.imdb)return a.imdb===b.imdb;
  if(a.tvdb&&b.tvdb)return a.tvdb===b.tvdb;
  if(a.tmdb&&b.tmdb)return a.tmdb===b.tmdb;
  return !!a.year&&a.year===b.year&&[a.title,...a.aliases||[]].some(x=>[b.title,...b.aliases||[]].some(y=>titleKey(x)===titleKey(y)));
}
export async function providerDetail(p:SearchProvider,type:MediaType,record:string,fetcher:Fetcher=fetch):Promise<Match|undefined>{
  if(!configured(p))return;
  if(p==="OMDb"){
    if(!imdb(record))return;
    const v=await omdb(fetcher,{i:record,plot:"full"});
    if(v.Type&&v.Type!==(type==="tv"?"series":"movie"))return;
    return omdbMatch(v);
  }
  if(!id(record))return;
  if(p==="TMDB")return tmdbMatch(await tmdb(fetcher,type+"/"+record,{append_to_response:"videos,external_ids"}),type);
  if(p==="TVmaze")return type==="tv"?mazeMatch(await maze(fetcher,"shows/"+record)):undefined;
  const path=(type==="tv"?"series/":"movies/")+record;
  const data=await tvdb(fetcher,path+"/extended");
  const result=tvdbMatch(data);
  if(!result)return;
  try{const pt=await tvdb(fetcher,path+"/translations/por");result.title=string(pt?.name)||result.title;result.description=text(pt?.overview)||result.description}catch{}
  return result;
}
export async function fanart(match:Match,type:MediaType,fetcher:Fetcher=fetch):Promise<Art>{
  if(!configured("Fanart.tv"))return {};
  const record=type==="tv"?(match.tvdb||match.tmdb||match.imdb):(match.tmdb||match.imdb);
  if(!record)return {};
  const source=type==="tv"&&match.tvdb?"tvdb":match.tmdb?"tmdb":"imdb";
  const v=await json(fetcher,query("https://webservice.fanart.tv/v3.2/"+(type==="tv"?"tv/":"movies/")+record,{source}),{headers:{"api-key":process.env.FANART_API_KEY!}});
  const select=(items:unknown)=>list(items).filter(x=>image(x.url)).sort((a,b)=>{
    const rank=(x:any)=>x.lang==="pt"||x.lang==="pt-BR"?3:x.lang==="00"||!x.lang?2:x.lang==="en"?1:0;
    return rank(b)-rank(a)||(Number(b.width)||0)-(Number(a.width)||0)||(Number(b.likes)||0)-(Number(a.likes)||0);
  })[0]?.url as string|undefined;
  return {image:select(type==="tv"?v.tvposter:v.movieposter),backdrop:select(type==="tv"?v.showbackground:v.moviebackground),logo:select(type==="tv"?v.hdtvlogo:v.hdmovielogo)};
}
async function safe<T>(f:()=>Promise<T>,fallback:T):Promise<T>{try{return await f()}catch{return fallback}}
function merge(primary:Match,other:Match){
  const used:MetadataProvider[]=primary.metadataSources??[primary.provider];
  let changed=false;
  for(const k of ["description","image","backdrop","genre","duration","trailerId"] as const){
    if(!primary[k]&&other[k]){(primary as any)[k]=other[k];changed=true}
  }
  primary.imdb ||= other.imdb;primary.tvdb ||= other.tvdb;primary.tmdb ||= other.tmdb;
  if(changed&&!used.includes(other.provider))used.push(other.provider);
  primary.metadataSources=used;
}
export async function searchMetadata(type:MediaType,title:string,fetcher:Fetcher=fetch):Promise<Match[]>{
  fetcher=bounded(fetcher);
  const first=await safe(()=>searchProvider("TMDB",type,title,fetcher),[]);
  const main=exactMatch(first,title);
  if(main)return [main,...first.filter(m=>m!==main)].slice(0,6);
  const others=(await Promise.all(providers.slice(1).map(p=>safe(()=>searchProvider(p,type,title,fetcher),[])))).flat();
  const combined:Match[]=[];
  for(const m of [...first,...others])if(!combined.some(v=>compatible(v,m)))combined.push(m);
  const exact=combined.filter(m=>[m.title,...m.aliases||[]].some(a=>titleKey(a)===titleKey(title)));
  return [...exact,...combined.filter(m=>!exact.includes(m))].slice(0,6);
}
async function complete(primary:Match,type:MediaType,fetcher:Fetcher,forceArt=false){
  primary.metadataSources=[primary.provider];
  // Independent providers run concurrently only when data is missing; require exact identity.
  if(!primary.description||!primary.image||!primary.genre||(type==="movie"&&!primary.duration)){
    const others=await Promise.all(providers.filter(p=>p!==primary.provider).map(async p=>{
      const rows=await safe(()=>searchProvider(p,type,primary.title,fetcher),[]);
      const match=rows.filter(row=>compatible(primary,row));
      if(match.length!==1)return;
      const found=match[0];
      if((!found.description||!found.genre)&&found.id&&p!=="TVmaze"){
        const detail=await safe(()=>providerDetail(p,type,String(found.id),fetcher),undefined);
        if(detail&&compatible(primary,detail))return detail;
      }
      return found;
    }));
    for(const a of others)if(a)merge(primary,a);
  }
  if(forceArt||!primary.image){
    const art=await safe(()=>fanart(primary,type,fetcher),{} as Art);
    if(!primary.image&&(art.image||art.backdrop)){primary.image=art.image||art.backdrop;primary.metadataSources.push("Fanart.tv")}
    if(!primary.backdrop&&art.backdrop){primary.backdrop=art.backdrop;if(!primary.metadataSources.includes("Fanart.tv"))primary.metadataSources.push("Fanart.tv")}
    return {...primary,artwork:art};
  }
  return primary;
}
export async function detailMetadata(p:SearchProvider,type:MediaType,record:string,fetcher:Fetcher=fetch,forceArt=false){
  fetcher=bounded(fetcher);
  const primary=await providerDetail(p,type,record,fetcher);
  return primary?complete(primary,type,fetcher,forceArt):undefined;
}
export async function resolveMetadata(type:MediaType,title:string,requestedYear="",coordinates?:{season:number;episode:number},fetcher:Fetcher=fetch){
  fetcher=bounded(fetcher);
  const first=await safe(()=>searchProvider("TMDB",type,title,fetcher),[]);
  let primary=exactMatch(first,title,requestedYear);
  if(!primary){
    // Don't silently select a remake if TMDB returned multiple exact titles with no year.
    const matchesTitle=(v:Match)=>(!requestedYear||v.year===requestedYear)&&[v.title,...v.aliases||[]].some(a=>titleKey(a)===titleKey(title));
    if(first.filter(matchesTitle).length>1)return;
    const groups=await Promise.all(providers.slice(1).map(p=>safe(()=>searchProvider(p,type,title,fetcher),[])));
    if(groups.some(g=>g.filter(matchesTitle).length>1))return;
    const exact=groups.map(g=>exactMatch(g,title,requestedYear)).filter((v):v is Match=>!!v);
    if(!exact.length||exact.some(v=>v!==exact[0]&&!compatible(exact[0],v)))return;
    primary=exact[0];
  }
  if(primary.id&&primary.provider!=="TVmaze"&&(!primary.description||!primary.image||!primary.genre||(type==="movie"&&!primary.duration)||primary.provider==="OMDb")){
    const more=await safe(()=>providerDetail(primary!.provider,type,String(primary!.id),fetcher),undefined);
    if(more){const previous=primary;primary={...previous,...more,title:more.title||previous.title,description:more.description||previous.description,image:more.image||previous.image,genre:more.genre||previous.genre}}
  }
  if(type==="tv"&&coordinates&&coordinates.episode>0&&primary.id){
    const {season,episode}=coordinates;
    try{
      let e:any;
      if(primary.provider==="TMDB")e=await tmdb(fetcher,"tv/"+primary.id+"/season/"+season+"/episode/"+episode);
      if(primary.provider==="TVmaze")e=await maze(fetcher,"shows/"+primary.id+"/episodebynumber",{season:String(season),number:String(episode)});
      if(primary.provider==="TheTVDB"){
        const data=await tvdb(fetcher,"series/"+primary.id+"/episodes/default",{season:String(season),episodeNumber:String(episode)});
        e=list(data?.episodes).find(x=>x.seasonNumber===season&&x.number===episode);
      }
      if(primary.provider==="OMDb")e=await omdb(fetcher,{i:String(primary.id),Season:String(season),Episode:String(episode),plot:"full"});
      primary.episodeTitle=string(e?.name||e?.Title);primary.episodeDescription=text(e?.overview||e?.summary||e?.Plot);
    }catch{}
  }
  return complete(primary,type,fetcher);
}
export async function metadataHealth(probe:boolean,fetcher:Fetcher=fetch){
  fetcher=bounded(fetcher,9500);
  return Promise.all(metadataProviders.map(async provider=>{
    const enabled=configured(provider),variable=keys[provider]||undefined;
    if(!enabled||!probe)return {provider,variable,state:enabled?"configured":"missing"};
    try{
      if(provider==="Fanart.tv")await fanart({provider:"TMDB",id:550,title:"Fight Club",year:"1999",tmdb:"550"},"movie",fetcher);
      else await searchProvider(provider,provider==="TVmaze"?"tv":"movie",provider==="TVmaze"?"Breaking Bad":"Inception",fetcher,true);
      return {provider,variable,state:"online"};
    }catch(e){return {provider,variable,state:"error",message:e instanceof ProviderError?e.message:"Serviço indisponível"}}
  }));
}
