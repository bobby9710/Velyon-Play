// Deliberately separate URI; never reads VELYON_MONGODB_URI or deploy secrets.
import {MongoClient} from "mongodb";
import {writeFile} from "node:fs/promises";
import {parseArgs} from "node:util";
import {CatalogStore} from "./catalog-store.ts";

const {values}=parseArgs({options:{
  scope:{type:"string"},mode:{type:"string",default:"dry-run"},confirm:{type:"string"},out:{type:"string"},
},strict:true});
const scope=values.scope;
const mode=values.mode;
if(!/^catalog-(development|preview|production)$/.test(scope??"")||
    !["dry-run","apply","rollback-dry-run","rollback","export"].includes(mode))
  throw Error("Informe --scope catalog-development|catalog-preview|catalog-production e --mode dry-run|apply|rollback-dry-run|rollback|export.");
if(["apply","rollback"].includes(mode)&&values.confirm!==scope)
  throw Error("Operação de escrita: confirme explicitamente com --confirm "+scope+".");
if(mode==="export"&&!values.out)throw Error("Informe --out caminho-privado.json. O arquivo não será sobrescrito.");
const uri=process.env.VELYON_CATALOG_MIGRATION_URI?.trim();
if(!uri)throw Error("Defina VELYON_CATALOG_MIGRATION_URI para a base autorizada.");
const client=new MongoClient(uri,{serverSelectionTimeoutMS:5000,ignoreUndefined:true});
try{
  const store=new CatalogStore(client,client.db("velyon_play"),scope);
  if(mode==="apply")await store.ensureIndexes();
  if(mode==="export"){
    const {catalog}=await store.transaction(s=>store.read(s));
    await writeFile(values.out,JSON.stringify(catalog,null,2),{flag:"wx",mode:0o600});
    console.log(JSON.stringify({scope,mode,items:catalog.items.length,revision:catalog.revision}));
  }else{
    const result=await store.transaction(s=>mode.startsWith("rollback")?store.rollback(s,mode==="rollback"):store.migrate(s,mode==="apply"));
    console.log(JSON.stringify({scope,mode,...result},null,2));
  }
}catch(error){
  // Avoid logging URI/credentials or catalogue contents.
  console.error(error.name==="CatalogError"?error.message:"Operação interrompida. Verifique a conexão, as permissões, o replica set e os dados localmente.");
  process.exitCode=1;
}finally{await client.close()}
