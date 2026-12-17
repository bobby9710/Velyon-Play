import {shorts} from "../scripts/shorts.ts";
import {shareApproved,DriveError,type Managed} from "../scripts/storage-drive.ts";
import {randomUUID,createHash} from "node:crypto";
import {MongoClient} from "mongodb";
import {readAccount,isAccountOrigin} from "../scripts/account-session.ts";
import {catalogAdminAuthorized} from "../scripts/catalog-admin-auth.ts";
import {normalizeLink,drivePreview,type Submission} from "../src/communitySource.ts";
import {draftFromSource,importedEntries,type ImportDraft} from "../src/catalogImport.ts";
import {videoSource,parseSharedCatalog,seriesName,type SharedCatalog} from "../src/sharedCatalog.ts";
import {httpsUrl} from "../src/catalogValidation.ts";
import {youtubeMetadata} from "./catalog-import.ts";
import {readStoredCatalog} from "./catalog-shared.ts";

let client:MongoClient|undefined;
let ttl:Promise<string>|undefined;
type Row=Submission & {managed?:Managed;owner:string;environment:string;authorized:true;reviewed?:number};
class Invalid extends Error {}
function field(value:unknown,max=250){
  if(typeof value!=="string"||value.length>max)throw new Invalid("Confira os campos e o tamanho dos textos.");
  return value.trim();
}
function source(input:string){
  try{return normalizeLink(input)}catch(e){throw new Invalid((e as Error).message)}
}
export function validateDraft(d:ImportDraft):ImportDraft{
  const url=source(d.url);
  const title=field(d.title),kind=d.kind,seriesTitle=field(d.seriesTitle);
  const image=field(d.image,2048);
  if(!title||!["Filme","Série","Anime"].includes(kind)||image&&!httpsUrl(image))
    throw new Invalid("Revise título, tipo e link HTTPS da capa.");
  if(kind!=="Filme"&&(!seriesTitle||![d.season,d.episode].every(n=>Number.isSafeInteger(n)&&n>0&&n<100000)))
    throw new Invalid("Informe série, temporada e episódio.");
  if(d.durationMinutes!==undefined&&(!Number.isFinite(d.durationMinutes)||d.durationMinutes<=0||d.durationMinutes>1440))throw new Invalid("Duração inválida.");
  if(d.year!==undefined&&(!Number.isInteger(d.year)||d.year<1888||d.year>2100))throw new Invalid("Ano inválido.");
  if(d.genre==="Shorts"&&d.durationMinutes&&d.durationMinutes>3)throw new Invalid("Shorts devem ter até 3 minutos.");
  return {title,kind,url,original:"",seriesTitle,season:kind==="Filme"?1:d.season,episode:kind==="Filme"?0:d.episode,
    image,genre:field(d.genre,100),description:field(d.description,4000),year:d.year,durationMinutes:d.durationMinutes};
}

export async function identify(input:string,hint="",fetcher=fetch){
  const url=source(input);
  const {youtubeId}=videoSource(url);
  const drive=drivePreview(url);
  const metadata=youtubeId?(await youtubeMetadata([youtubeId],fetcher,process.env.VELYON_YOUTUBE_API_KEY)).get(youtubeId):undefined;
  if(metadata?.blocked)throw new Invalid("O YouTube não permite incorporar este vídeo.");
  let name=hint.trim()||metadata?.original||"";
  if(drive&&!name){
    try{
      const r=await fetcher(drive,{redirect:"error",signal:AbortSignal.timeout(3500)});
      const html=r.ok?await r.text():"";
      const title=html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]||"";
      if(/ - Google Drive$/i.test(title))name=title.replace(/ - Google Drive$/i,"").replaceAll("&amp;","&");
    }catch{}
  }
  if(!name&&!drive&&!youtubeId)name=draftFromSource(url).original;
  const original=name.replace(/\.(mp4|webm|mkv|m3u8)$/i,"").replace(/[._]+/g," ").slice(0,250);
  const draft=draftFromSource(url,{...metadata,original});
  if(drive&&!name)draft.title="";
  if(youtubeId&&url.includes("/shorts/"))draft.genre="Shorts";
  draft.description=draft.description.slice(0,4000);
  const query=(draft.seriesTitle||draft.title).replace(/\s*\(?((?:19|20)\d{2})\)?$/,"").trim();
  const token=process.env.TMDB_READ_TOKEN;
  if(token&&query){
    try{
      const type=draft.kind==="Filme"?"movie":"tv";
      const r=await fetcher("https://api.themoviedb.org/3/search/"+type+"?language=pt-BR&include_adult=false&query="+encodeURIComponent(query),
        {headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(3500),redirect:"error"});
      const hits=r.ok?(await r.json()).results:[];
      const matches=hits.filter((v:any)=>!v.adult&&seriesName(v.title||v.name||"")===seriesName(query));
      const match=matches.length===1?matches[0]:matches.find((v:any)=>original.includes((v.release_date||v.first_air_date||"----").slice(0,4)));
      if(match){
        const genres:Record<number,string>={28:"Ação",12:"Aventura",16:"Animação",35:"Comédia",80:"Crime",99:"Documentário",18:"Drama",10751:"Família",14:"Fantasia",27:"Terror",10402:"Musical",9648:"Mistério",10749:"Romance",878:"Ficção científica",53:"Suspense",10759:"Ação",10765:"Fantasia"};
        draft.genre ||= genres[match.genre_ids?.[0]]||"";
        if(type==="movie")draft.title=match.title;
        else {
          draft.seriesTitle=match.name;
          if(match.origin_country?.includes("JP")&&match.genre_ids?.includes(16))draft.kind="Anime";
        }
        if(match.overview)draft.description=match.overview.slice(0,4000);
        if(/^\/[\w.-]+$/.test(match.poster_path))draft.image="https://image.tmdb.org/t/p/w780"+match.poster_path;
        draft.year=Number((match.release_date||match.first_air_date||"").slice(0,4))||undefined;
        if(type==="tv"&&Number.isSafeInteger(match.id)&&draft.episode>0){
          const episode=await fetcher("https://api.themoviedb.org/3/tv/"+match.id+"/season/"+draft.season+"/episode/"+draft.episode+"?language=pt-BR",
            {headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(2500),redirect:"error"});
          if(episode.ok){
            const details=await episode.json();
            if(details.name)draft.title=details.name.slice(0,250);
            if(details.overview)draft.description=details.overview.slice(0,4000);
          }
        }
      }
    }catch{}
  }
  return draft;
}

export function publishDraft(catalog:SharedCatalog,draft:ImportDraft){
  if(!draft.image)throw new Invalid("Inclua uma capa HTTPS antes de aprovar.");
  try{
    const {entries}=importedEntries([draft],catalog.items,"Autorização declarada pelo colaborador",randomUUID);
    if(!entries.length)throw new Invalid("Esta fonte já está publicada.");
    const next=parseSharedCatalog({...catalog,revision:catalog.revision+1,items:[{...entries[0],addedAt:Date.now()},...catalog.items]});
    if(Buffer.byteLength(JSON.stringify(next))>1048576)throw new Invalid("Catálogo acima do limite de 1 MB.");
    return next;
  }catch(e){throw new Invalid((e as Error).message)}
}

export default async function handler(req:any,res:any){
  res.setHeader("Cache-Control","private, no-store");
  const owner=readAccount(req.headers.cookie);
  const key=process.env.VELYON_CATALOG_ADMIN_KEY;
  const admin=!!key&&key.length>=32&&catalogAdminAuthorized(req.headers.authorization,key);
  if(!owner&&!admin)return res.status(401).json({error:"Entre na sua conta para participar."});
  if(req.headers.authorization&&!admin)return res.status(403).json({error:"Acesso administrativo inválido."});
  if(!["GET","POST"].includes(req.method))return res.status(405).end();
  if(req.method==="POST"&&!admin&&!isAccountOrigin(req.headers.origin,req.headers.host))return res.status(403).end();
  const environment=process.env.VERCEL_ENV||"development";
  const uri=process.env.VELYON_MONGODB_URI?.trim();
  if(!uri)return res.status(503).json({error:"Comunidade indisponível."});
  try{
    client??=new MongoClient(uri,{maxPoolSize:4,serverSelectionTimeoutMS:5000,ignoreUndefined:true});
    const db=client.db("velyon_play");
    if(req.query?.shorts==="1"){
      if(!owner)return res.status(401).end();
      return await shorts(db,req,res,owner,environment,admin);
    }
    const rows=db.collection<Row>("community_submissions");
    if(req.method==="GET"){
      const filter=admin?{environment,status:"Pendente" as const}:{environment,owner:owner!};
      const list=await rows.find(filter,{projection:{owner:0,environment:0,...(!admin?{managed:0}:{})}}).sort({created:admin?1:-1}).limit(50).toArray();
      return res.json({list});
    }
    const b=req.body;
    if(!b||JSON.stringify(b).length>16000)throw new Invalid("Envio inválido.");
    if(b.action==="identify"||b.action==="submit"){
      if(!owner)return res.status(401).end();
      const now=Date.now();
      const limits=db.collection<{_id:string;count:number;expiresAt:Date}>("community_limits");
      ttl??=limits.createIndex({expiresAt:1},{expireAfterSeconds:0}).catch(error=>{ttl=undefined;throw error});
      await ttl;
      const limit=await limits.findOneAndUpdate(
        {_id:environment+":"+owner+":"+b.action+":"+Math.floor(now/3600000)},
        {$inc:{count:1},$setOnInsert:{expiresAt:new Date(now+7200000)}},{upsert:true,returnDocument:"after"});
      if((limit?.count||0)>(b.action==="identify"?60:20))return res.status(429).json({error:"Limite de envios por hora atingido."});
      if(b.action==="identify"){
        if(b.fileName){
          const name=field(b.fileName,234);
          const draft=await identify("https://example.org/upload.mp4",field(b.hint??"")||name);
          return res.json({draft:{...draft,url:""}});
        }
        return res.json({draft:await identify(b.url,field(b.hint??""))});
      }
      if(b.authorized!==true||!b.draft)throw new Invalid("Confirme a autorização para compartilhar.");
      const draft=validateDraft(b.draft);
      const _id=createHash("sha256").update(JSON.stringify([environment,owner,draft.url])).digest("hex");
      const row:Row={_id,environment,owner,authorized:true,draft,created:now,status:"Pendente"};
      await rows.replaceOne({_id,status:"Recusado"},row,{upsert:true});
      return res.json({ok:true});
    }
    if(!admin)return res.status(403).json({error:"Apenas administradores podem revisar."});
    const _id=field(b.id,64);
    if(!["approve","reject"].includes(b.action))throw new Invalid("Ação inválida.");
    const catalogs=db.collection<SharedCatalog & {_id:string}>("shared_catalogs");
    const result=await client.withSession(session=>session.withTransaction(async()=>{
      const filter={_id,environment,status:"Pendente" as const,created:b.created};
      if(!Number.isSafeInteger(b.created))throw new Invalid("Envio inválido.");
      const row=await rows.findOne(filter,{session});
      if(!row)throw new Invalid("Envio já revisado ou atualizado.");
      const reviewed=Date.now();
      if(b.action==="reject"){
        await rows.updateOne(filter,{$set:{status:"Recusado",reviewed,reason:field(b.reason??"",300)}},{session});
        return {ok:true};
      }
      const draft=validateDraft(b.draft??row.draft);
      if(draft.url!==row.draft.url)throw new Invalid("A fonte não pode ser trocada.");
      const id="catalog-"+environment;
      const stored=await catalogs.findOne({_id:id},{session});
      const next=publishDraft(stored?readStoredCatalog(stored):{version:1,revision:0,items:[]},draft);
      await catalogs.updateOne({_id:id},{$set:next},{session,upsert:true});
      await rows.updateOne(filter,{$set:{draft,status:"Aprovado",reviewed}},{session});
      if(row.managed)await shareApproved(db,row.managed);
      return {catalog:next};
    }));
    return res.json(result);
  }catch(e:any){
    if(e instanceof Invalid||e instanceof DriveError)return res.status(400).json({error:e.message});
    if(e.code===11000)return res.status(409).json({error:"Já existe um envio para este link."});
    return res.status(503).json({error:"Falha ao acessar a comunidade. Tente novamente."});
  }
}
