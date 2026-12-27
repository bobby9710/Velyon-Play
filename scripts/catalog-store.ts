// All writers (including Community) use this repository. No migration runs on request.
import { BSON, MongoClient, type ClientSession, type Db, type Filter } from "mongodb";
import type { Item } from "../src/catalog.ts";
import type { DriveEdit } from "../src/driveEdits.ts";
import { parseSharedCatalog, sharedCatalogMaxBytes, sharedCatalogSizeError, type SharedCatalog } from "../src/sharedCatalog.ts";
import { applyCatalogDelta, catalogConflict, catalogLegacyLimit, settingsOf, catalogKinds, type CatalogKind, type CatalogPage, type CatalogSettings } from "../src/catalogProtocol.ts";
import { compileSearch,orderSearchHits,type SearchKind,type SearchHit,type SearchMeta,type SearchPage } from "../src/discoverySearch.ts";
import { sourceKey } from "../src/catalogImport.ts";

type Legacy = SharedCatalog & {_id:string; migrated?:boolean};
type State = {_id:string; revision:number; hasDriveEdits:boolean; settings:CatalogSettings};
type Group = "items" | "drive";
type Row = {scope:string; group:Group; key:string; position:number; item?:Item; edit?:DriveEdit; source?:string; episode?:string};
type Cursor = {scope:string; revision:number; group:Group; position:number; showDrive:boolean;kind?:CatalogKind};
export const catalogPageSize=200;
export const catalogPageTarget=768*1024;
const maxEntryBytes=2*1024*1024;
export const emptyCatalog=():SharedCatalog=>({version:1,revision:0,items:[]});
export class CatalogError extends Error { status:number; constructor(status:number,message:string){super(message);this.status=status} }

const optionalStoredFields = new Set([
  "stream","youtubeId","trailerId","addedAt","year","durationMinutes","seriesId","seriesTitle",
  "season","episode","alternateTitles","audioLanguages","subtitleLanguages","kidsApproved","kidsCategory","metadataSources",
]);
export function readStoredCatalog(stored:SharedCatalog):SharedCatalog {
  const items=stored.items.map(item=>Object.fromEntries(Object.entries(item).filter(([field,value])=>value!==null||!optionalStoredFields.has(field))));
  return parseSharedCatalog({...stored,items});
}
const json=(v:unknown)=>JSON.stringify(v);
const bytes=(v:unknown)=>Buffer.byteLength(json(v));
const equal=(a:unknown,b:unknown)=>json(a)===json(b);
function itemRow(scope:string,item:Item,position:number):Row {
  return {scope,group:"items",key:item.id,position,item,source:sourceKey(item),
    ...(item.seriesId&&{episode:json([item.kind,item.seriesId,item.season,item.episode])})};
}
function driveRow(scope:string,edit:DriveEdit,position:number):Row {
  return {scope,group:"drive",key:edit.key,position,edit};
}
function validateRow(row:Row){
  if(bytes(row)>maxEntryBytes)throw new CatalogError(413,"Um conteúdo ou edição excede 2 MiB. Reduza seus metadados.");
}
export function assertLegacyFits(catalog:SharedCatalog, message=sharedCatalogSizeError) {
  if(bytes(catalog)>sharedCatalogMaxBytes || BSON.calculateObjectSize(catalog,{ignoreUndefined:true})>=16*1024*1024)
    throw new CatalogError(413,message);
}
function stateOf(scope:string,c:SharedCatalog):State {
  return {_id:scope,revision:c.revision,hasDriveEdits:c.driveEdits!==undefined,settings:settingsOf(c)};
}
function mergeState(state:State,rows:Row[]):SharedCatalog {
  return parseSharedCatalog({version:1,revision:state.revision,...state.settings,
    items:rows.filter(r=>r.group==="items").map(r=>r.item!),
    ...(state.hasDriveEdits&&{driveEdits:rows.filter(r=>r.group==="drive").map(r=>r.edit!)})});
}
const sorted={group:1,position:1} as const;
const encodeCursor=(v:Cursor)=>Buffer.from(json(v)).toString("base64url");
function decodeCursor(raw:string):Cursor {
  try{
    if(raw.length>4096||!/^[\w-]+$/.test(raw))throw Error();
    const c=JSON.parse(Buffer.from(raw,"base64url").toString());
    if(!Number.isSafeInteger(c.revision)||c.revision<0||!["items","drive"].includes(c.group)||
       !Number.isSafeInteger(c.position)||typeof c.scope!=="string"||typeof c.showDrive!=="boolean"||(c.kind!==undefined&&!catalogKinds.includes(c.kind)))throw Error();
    return c;
  }catch{throw new CatalogError(400,"Cursor de catálogo inválido.")}
}

// Existing position values are kept on normal append/prepend/delete and metadata changes.
// Arbitrary legacy reordering is supported, with a full position rebalance only if necessary.
export function planRows(scope:string,group:Group,previous:Row[],next:Item[]|DriveEdit[]):Row[]{
  const old=new Map(previous.map(r=>[r.key,r]));
  const keys=next.map(v=>group==="items"?(v as Item).id:(v as DriveEdit).key);
  const retained=keys.filter(k=>old.has(k));
  const retainedSet=new Set(retained);
  const expected=previous.filter(r=>retainedSet.has(r.key)).map(r=>r.key);
  const first=keys.findIndex(k=>old.has(k));
  const last=keys.findLastIndex(k=>old.has(k));
  const stable=equal(retained,expected)&&!keys.slice(first,last+1).some(k=>!old.has(k));
  const min=first<0?0:old.get(keys[first])!.position;
  const max=last<0?0:old.get(keys[last])!.position;
  return next.map((v,i)=>{
    const position=stable&&first>=0 ? (i<first?min-first+i:i>last?max+i-last:old.get(keys[i])!.position) : i;
    const row=group==="items"?itemRow(scope,v as Item,position):driveRow(scope,v as DriveEdit,position);
    validateRow(row);return row;
  });
}

// Legacy manual catalogues can contain multiple entries for a source; do not
// delete or reject unchanged duplicates during migration. Reject NEW duplicates.
function validateNewSources(before:SharedCatalog,next:SharedCatalog){
  const prior=new Map(before.items.map(i=>[i.id,sourceKey(i)]));
  const count=new Map<string,number>();
  for(const i of next.items){const k=sourceKey(i)!;count.set(k,(count.get(k)??0)+1)}
  for(const i of next.items){
    const k=sourceKey(i)!;
    if(prior.get(i.id)!==k&&(count.get(k)??0)>1)throw new CatalogError(400,"Esta fonte já está publicada.");
  }
}

export class CatalogStore {
  private legacy;
  private states;
  private rows;
  client:MongoClient;
  scope:string;
  constructor(client:MongoClient,db:Db,scope:string){
    this.client=client;this.scope=scope;
    this.legacy=db.collection<Legacy>("shared_catalogs");
    this.states=db.collection<State>("shared_catalog_v2_state");
    this.rows=db.collection<Row>("shared_catalog_v2_entries");
  }
  // Explicit only (migration/CI). No index creation privileges needed at request time.
  async ensureIndexes(){
    // Create all collections outside a transaction, including an empty legacy DB.
    await this.states.createIndex({revision:1},{name:"catalog_revision"});
    await this.legacy.createIndex({migrated:1},{name:"catalog_migration_marker"});
    await this.rows.createIndexes([
      {key:{scope:1,group:1,key:1},name:"catalog_identity",unique:true},
      {key:{scope:1,group:1,position:1},name:"catalog_page",unique:true},
      {key:{scope:1,episode:1},name:"catalog_episode",unique:true,partialFilterExpression:{episode:{$exists:true}}},
      {key:{scope:1,source:1},name:"catalog_source",partialFilterExpression:{source:{$exists:true}}},
      {key:{scope:1,"item.kind":1,"item.kidsApproved":1},name:"catalog_kind_kids"},
      {key:{scope:1,"item.seriesId":1,"item.season":1,"item.episode":1},name:"catalog_series"},
    ]);
  }
  transaction<T>(work:(session:ClientSession)=>Promise<T>){
    return this.client.withSession(s=>s.withTransaction(()=>work(s),{readConcern:{level:"snapshot"},writeConcern:{w:"majority"}}));
  }
  async read(session:ClientSession){
    const state=await this.states.findOne({_id:this.scope},{session});
    if(state){
      const rows=await this.rows.find({scope:this.scope},{session,projection:{_id:0}}).sort(sorted).toArray();
      return {catalog:mergeState(state,rows),state,rows};
    }
    const doc=await this.legacy.findOne({_id:this.scope},{session});
    if(doc?.migrated)throw new CatalogError(503,"Estado do catálogo indisponível. Não será usado um backup desatualizado.");
    return {catalog:doc?readStoredCatalog(doc):emptyCatalog(),state:null,rows:[] as Row[]};
  }
  async page(session:ClientSession,rawCursor:string|undefined,showDrive:boolean,kind?:CatalogKind){
    const state=await this.states.findOne({_id:this.scope},{session});
    if(!state){
      if(rawCursor)throw new CatalogError(409,catalogConflict);
      return null;
    }
    const cursor=rawCursor?decodeCursor(rawCursor):undefined;
    if(cursor&&(cursor.scope!==this.scope||cursor.revision!==state.revision||cursor.showDrive!==showDrive||cursor.kind!==kind))throw new CatalogError(409,catalogConflict);
    if(cursor?.group==="drive"&&!showDrive)throw new CatalogError(400,"Cursor de catálogo inválido.");
    // Items first, private Drive edits second. Cursor sort order is explicit.
    const groups:Group[]=showDrive&&state.hasDriveEdits?["items","drive"]:["items"];
    if(cursor&&!groups.includes(cursor.group))throw new CatalogError(400,"Cursor de catálogo inválido.");
    const page:CatalogPage={format:2,version:1,revision:state.revision,settings:state.settings,items:[],scopedQueries:true,searchQueries:true,...(kind&&{kind}),
      ...(showDrive&&state.hasDriveEdits&&{driveEdits:[]}),nextCursor:null};
    let last:Row|undefined,count=0,size=bytes(page);
    for(const group of groups){
      if(cursor&&groups.indexOf(group)<groups.indexOf(cursor.group))continue;
      const filter:Filter<Row>={scope:this.scope,group,...(kind&&group==="items"&&{"item.kind":kind==="episodic"?{$in:["Série","Anime"]}:kind})};
      if(cursor?.group===group)filter.position={$gt:cursor.position};
      // Limit both count and bytes; cursor iteration avoids fetching the full catalogue.
      const query=this.rows.find(filter,{session,projection:{_id:0}}).sort({position:1}).limit(catalogPageSize+1).batchSize(100);
      try{
        for await(const row of query){
          const entry=group==="items"?row.item!:row.edit!;
          const cost=bytes(entry)+1;
          if(count&&(count>=catalogPageSize||size+cost>catalogPageTarget)){
            page.nextCursor=encodeCursor({scope:this.scope,revision:state.revision,group:last!.group,position:last!.position,showDrive,kind});
            return page;
          }
          if(group==="items")page.items.push(row.item!);else page.driveEdits!.push(row.edit!);
          count++;size+=cost;last=row;
        }
      }finally{await query.close()}
    }
    return page;
  }
  // Read-only indexed scope scan. Rank projected metadata server-side; only
  // fetch full documents for the selected page, never send the whole catalog.
  async search(session:ClientSession,query:string,kind:SearchKind,rawCursor?:string):Promise<SearchPage|null>{
    const state=await this.states.findOne({_id:this.scope},{session});
    if(!state){if(rawCursor)throw new CatalogError(409,catalogConflict);return null}
    let offset=0;
    if(rawCursor){
      try{
        if(rawCursor.length>4096||!/^[\w-]+$/.test(rawCursor))throw Error();
        const c=JSON.parse(Buffer.from(rawCursor,"base64url").toString());
        if(c.scope!==this.scope||c.revision!==state.revision||c.query!==query||c.kind!==kind)throw new CatalogError(409,catalogConflict);
        if(!Number.isSafeInteger(c.offset)||c.offset<0||c.offset>10000)throw Error();
        offset=c.offset;
      }catch(e){if(e instanceof CatalogError)throw e;throw new CatalogError(400,"Cursor de pesquisa inválido.")}
    }
    const score=compileSearch(query,kind),hits:SearchHit<SearchMeta>[]=[];
    const filter:Filter<Row>={scope:this.scope,group:"items",...(kind!=="Todos"&&{"item.kind":kind})};
    const scan=this.rows.find(filter,{session,projection:{_id:0,position:1,"item.id":1,"item.kind":1,"item.title":1,"item.seriesTitle":1,
      "item.seriesId":1,"item.alternateTitles":1,"item.genre":1,"item.description":1,"item.year":1,"item.season":1,"item.episode":1}})
      .sort({position:1}).batchSize(100);
    let count=0;
    try{
      for await(const row of scan){
        if(++count>10000)throw new CatalogError(503,"Catálogo acima do limite de pesquisa.");
        if(!row.item||row.item.genre==="Shorts")continue;
        const hit=score(row.item,row.position);
        if(hit){
          const {id,kind,seriesId,season,episode}=hit.item;
          // Retain only identifiers/order after scoring, not full metadata.
          hits.push({...hit,item:{id,kind,seriesId,season,episode,title:"",genre:"",description:""}});
        }
      }
    }finally{await scan.close()}
    const ranked=orderSearchHits(hits),selected=ranked.slice(offset,offset+48);
    const ids=selected.map(h=>h.item.id);
    const rows=ids.length?await this.rows.find({scope:this.scope,group:"items",key:{$in:ids}},{session,projection:{_id:0}}).toArray():[];
    const byId=new Map(rows.map(r=>[r.key,r.item!]));
    const page:SearchPage={search:1,revision:state.revision,items:[],total:ranked.length,nextCursor:null};
    let size=bytes(page);
    for(const id of ids){
      const item=byId.get(id);if(!item)throw new CatalogError(409,catalogConflict);
      const cost=bytes(item)+1;
      if(page.items.length&&size+cost>catalogPageTarget)break;
      page.items.push(item);size+=cost;
    }
    const next=offset+page.items.length;
    if(next<ranked.length)page.nextCursor=Buffer.from(json({scope:this.scope,revision:state.revision,query,kind,offset:next})).toString("base64url");
    return page;
  }
  async save(session:ClientSession,current:Awaited<ReturnType<CatalogStore["read"]>>,next:SharedCatalog){
    if(next.revision!==current.catalog.revision+1)throw new CatalogError(409,catalogConflict);
    if(!current.state){
      assertLegacyFits(next);
      const replacement:Legacy={...next,_id:this.scope};
      const result=await this.legacy.replaceOne({_id:this.scope,revision:current.catalog.revision,migrated:{$ne:true}},
        replacement,{session,upsert:current.catalog.revision===0,ignoreUndefined:true});
      if(!result.matchedCount&&!result.upsertedCount)throw new CatalogError(409,catalogConflict);
      return;
    }
    validateNewSources(current.catalog,next);
    const planned=[...planRows(this.scope,"items",current.rows.filter(r=>r.group==="items"),next.items),
      ...planRows(this.scope,"drive",current.rows.filter(r=>r.group==="drive"),next.driveEdits??[])];
    const token=(row:Row)=>json([row.group,row.key]);
    const old=new Map(current.rows.map(row=>[token(row),row]));
    const changed=planned.filter(row=>!equal(old.get(token(row)),row));
    const keep=new Set(planned.map(token));
    const changedKeys=new Set(changed.map(token));
    const removed=current.rows.filter(row=>!keep.has(token(row))||changedKeys.has(token(row)));
    // Revision CAS also serializes admin and Community writes; transaction rolls
    // back the entire revision if any item/index/submission update fails.
    const updated=await this.states.replaceOne({_id:this.scope,revision:current.catalog.revision},stateOf(this.scope,next),{session,ignoreUndefined:true});
    if(!updated.matchedCount)throw new CatalogError(409,catalogConflict);
    // Delete changed keys first: permits an atomic swap of episode coordinates.
    for(let i=0;i<removed.length;i+=500)await this.rows.bulkWrite(removed.slice(i,i+500).map(r=>({deleteOne:{filter:{scope:this.scope,group:r.group,key:r.key}}})),{session});
    for(let i=0;i<changed.length;i+=500)await this.rows.insertMany(changed.slice(i,i+500),{session,ignoreUndefined:true});
  }
  async mutate(session:ClientSession,body:unknown,modern:boolean){
    const current=await this.read(session);
    const revision=(body as {revision?:number}|null)?.revision;
    if(revision!==current.catalog.revision)throw new CatalogError(409,catalogConflict);
    let next:SharedCatalog;
    try{
      if(modern){
        if(!current.state)throw new CatalogError(409,"O catálogo voltou ao formato anterior. Atualize a lista.");
        next=applyCatalogDelta(current.catalog,body);
      }else {
        // Legacy POST historically used $set: omitted optional configuration
        // remains in place for old clients that do not know about it.
        const supplied=parseSharedCatalog(body);
        next=parseSharedCatalog({...current.catalog,...supplied});
      }
    }catch(error){if(error instanceof CatalogError)throw error;throw new CatalogError(400,(error as Error).message)}
    next.revision++;
    if(!modern){
      assertLegacyFits(current.catalog,catalogLegacyLimit);
      assertLegacyFits(next,catalogLegacyLimit);
    }
    await this.save(session,current,next);
    return modern?{format:2,revision:next.revision}:next;
  }

  // Migration/rollback are explicit commands, never invoked from API handlers.
  async migrate(session:ClientSession,apply:boolean){
    const current=await this.read(session);
    if(current.state)return {alreadyMigrated:true,revision:current.catalog.revision,items:current.catalog.items.length};
    const c=current.catalog;
    const rows=[...planRows(this.scope,"items",[],c.items),...planRows(this.scope,"drive",[],c.driveEdits??[])];
    const result={revision:c.revision,items:c.items.length,driveEdits:c.driveEdits?.length??0,legacyBytes:bytes(c),apply};
    if(!apply)return result;
    // Keep the entire legacy snapshot and fence it. The v2 marker and rows
    // become visible atomically. Never overwrite unexplained staging rows.
    if(await this.rows.countDocuments({scope:this.scope},{session}))throw new CatalogError(409,"Há registros v2 sem estado; investigue antes de migrar.");
    await this.legacy.updateOne({_id:this.scope,revision:c.revision},{$set:{migrated:true},$setOnInsert:{...c,_id:this.scope}},{session,upsert:true,ignoreUndefined:true});
    for(let i=0;i<rows.length;i+=500)await this.rows.insertMany(rows.slice(i,i+500),{session,ignoreUndefined:true});
    await this.states.insertOne(stateOf(this.scope,c),{session,ignoreUndefined:true});
    const check=await this.read(session);
    if(!equal(check.catalog,c))throw new Error("Verificação de paridade falhou.");
    return result;
  }
  async rollback(session:ClientSession,apply:boolean){
    const current=await this.read(session);
    if(!current.state)return {alreadyLegacy:true,revision:current.catalog.revision,items:current.catalog.items.length};
    const c={...current.catalog,revision:current.catalog.revision+1};
    assertLegacyFits(c,"Rollback sem perda não cabe no formato 0.2.25. Preserve v2 e exporte os dados; nenhuma alteração foi feita.");
    const result={revision:c.revision,items:c.items.length,legacyBytes:bytes(c),apply};
    if(!apply)return result;
    const replacement:Legacy={...c,_id:this.scope};
    const restored=await this.legacy.replaceOne({_id:this.scope,migrated:true},replacement,{session,ignoreUndefined:true});
    if(!restored.matchedCount)throw new CatalogError(409,"Backup legado ausente ou alterado; rollback interrompido.");
    await this.states.deleteOne({_id:this.scope,revision:current.catalog.revision},{session});
    await this.rows.deleteMany({scope:this.scope},{session});
    return result;
  }
}
