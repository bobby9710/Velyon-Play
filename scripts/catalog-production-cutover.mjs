// Operator-only CLI: never import into a deploy or route. No secrets or catalogue rows in logs.
import {createHash,createCipheriv,createDecipheriv,randomBytes,timingSafeEqual} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {MongoClient} from "mongodb";
import {CatalogStore,assertLegacyFits} from "./catalog-store.ts";

const scope="catalog-production",base="https://velyon-play.vercel.app";
const fail=message=>{throw new CutoverError(message)};
class CutoverError extends Error {}
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==="object")return Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])]));
  return value;
}
export const fingerprint=value=>createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
export function backupKey(value){
  const key=Buffer.from(value??"","base64");
  if(key.length!==32||key.toString("base64")!==value)fail("Chave de backup inválida: use 32 bytes aleatórios em Base64.");
  return key;
}
export function seal(catalog,key){
  const nonce=randomBytes(12),aad=Buffer.from("velyon-catalog-production-backup-v1");
  const cipher=createCipheriv("aes-256-gcm",key,nonce);cipher.setAAD(aad);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(catalog),"utf8"),cipher.final()]);
  return {format:"velyon-catalog-production-backup-v1",algorithm:"aes-256-gcm",nonce:nonce.toString("base64"),tag:cipher.getAuthTag().toString("base64"),ciphertext:ciphertext.toString("base64")};
}
export function unseal(envelope,key){
  if(envelope.format!=="velyon-catalog-production-backup-v1"||envelope.algorithm!=="aes-256-gcm")fail("Formato de backup inválido.");
  const decipher=createDecipheriv("aes-256-gcm",key,Buffer.from(envelope.nonce,"base64"));
  decipher.setAAD(Buffer.from(envelope.format));decipher.setAuthTag(Buffer.from(envelope.tag,"base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext,"base64")),decipher.final()]).toString("utf8"));
}
export function guard(catalog,expected){
  if(!/^[a-f0-9]{64}$/.test(expected??"")||!timingSafeEqual(Buffer.from(fingerprint(catalog),"hex"),Buffer.from(expected,"hex")))fail("Assinatura divergente. Nenhuma migração executada; repita o dry-run.");
}
export function comparePublic(catalog,publicCatalog){
  const visible={...catalog};
  if(publicCatalog.driveEdits===undefined)delete visible.driveEdits;
  if(fingerprint(visible)!==fingerprint(publicCatalog))fail("O catálogo no MongoDB diverge da API pública. Interrompido.");
}
async function get(path,accept="application/json"){
  const response=await fetch(base+path,{headers:{Accept:accept,"Cache-Control":"no-cache"},signal:AbortSignal.timeout(25000),redirect:"error"});
  if(!response.ok)fail("API pública indisponível: HTTP "+response.status);
  return response.json();
}
export async function smoke(catalog,modern){
  const manifest=await get("/android-update.json");
  if(manifest.version!=="0.2.26")fail("Versão pública diferente da 0.2.26 homologada. Interrompido.");
  const legacy=await get("/api/catalog-shared");
  comparePublic(catalog,legacy);
  const accept="application/json; velyon-catalog=2";
  let page=await get("/api/catalog-shared",accept);
  if(!modern){if(page.format===2)fail("O catálogo já está em V2.");comparePublic(catalog,page);return;}
  const first=page,items=[],drive=[],cursors=new Set();
  for(;;){
    if(page.format!==2||page.revision!==catalog.revision||fingerprint(page.settings)!==fingerprint(first.settings)||!Array.isArray(page.items)||page.items.length>200)fail("Página incompatível ou revisão divergente.");
    items.push(...page.items);drive.push(...(page.driveEdits??[]));
    if(items.length>10000||drive.length>10000)fail("Limite de validação excedido.");
    if(page.nextCursor===null)break;
    if(typeof page.nextCursor!=="string"||cursors.has(page.nextCursor)||cursors.size>10000)fail("Cursor inválido.");
    cursors.add(page.nextCursor);page=await get("/api/catalog-shared?cursor="+encodeURIComponent(page.nextCursor),accept);
  }
  comparePublic(catalog,{version:1,revision:first.revision,items,...first.settings,...(first.driveEdits!==undefined&&{driveEdits:drive})});
}
async function main(){
  const [phase,operation,mode,expected="",file]=process.argv.slice(2);
  if(!["prepare","apply"].includes(phase)||!["migrate","rollback"].includes(operation)||!["plan","apply"].includes(mode)||!file)fail("Argumentos inválidos.");
  if(phase==="apply"&&mode!=="apply")fail("Escrita exige modo apply.");
  if(mode==="apply"&&!/^[a-f0-9]{64}$/.test(expected))fail("Informe assinatura do dry-run anterior.");
  const uri=process.env.VELYON_CATALOG_MIGRATION_URI?.trim();
  if(!uri||!uri.startsWith("mongodb+srv://"))fail("Configure a URI SRV autorizada do Atlas.");
  const options=new URL(uri).searchParams;
  for(const [name,value] of options){
    const k=name.toLowerCase(),v=value.toLowerCase();
    if((["tls","ssl"].includes(k)&&v!=="true")||(["tlsinsecure","tlsallowinvalidcertificates","tlsallowinvalidhostnames","sslvalidate"].includes(k)&&v!==(k==="sslvalidate"?"true":"false")))fail("A conexão Atlas deve validar TLS e certificados.");
  }
  const key=backupKey(process.env.VELYON_CATALOG_BACKUP_KEY);
  const client=new MongoClient(uri,{serverSelectionTimeoutMS:10000,ignoreUndefined:true});
  let committed=false;
  try{
    const store=new CatalogStore(client,client.db("velyon_play"),scope);
    const check=async s=>{
      const current=await store.read(s);
      if(!current.catalog.items.length)fail("Catálogo vazio: banco ou escopo incorreto.");
      if(!!current.state!==(operation==="rollback"))fail("Estado do catálogo incompatível com a operação.");
      assertLegacyFits(current.catalog);
      if(mode==="apply")guard(current.catalog,expected);
      const plan=operation==="migrate"?await store.migrate(s,false):await store.rollback(s,false);
      return {current,plan};
    };
    const {current,plan}=await store.transaction(check);
    await smoke(current.catalog,!!current.state);
    const digest=fingerprint(current.catalog);
    if(phase==="prepare"){
      const envelope=seal(current.catalog,key);
      guard(unseal(envelope,key),digest);
      await writeFile(file,JSON.stringify(envelope)+"\n",{mode:0o600,flag:"wx"});
      console.log(JSON.stringify({operation,mode,scope,revision:current.catalog.revision,items:current.catalog.items.length,bytes:plan.legacyBytes,fingerprint:digest,backup:"AES-256-GCM verificado",api:"compatível"}));
      return;
    }
    // Only called AFTER encrypted artifact upload succeeds. Compare backup and
    // catalog again inside transaction, including retries, before any mutation.
    guard(unseal(JSON.parse(await readFile(file,"utf8")),key),expected);
    if(operation==="migrate")await store.ensureIndexes();
    const result=await store.transaction(async s=>{
      const {current:before}=await check(s);
      guard(before.catalog,expected);
      const output=operation==="migrate"?await store.migrate(s,true):await store.rollback(s,true);
      const after=await store.read(s);
      const target=operation==="rollback"?{...before.catalog,revision:before.catalog.revision+1}:before.catalog;
      guard(after.catalog,fingerprint(target));
      if(!!after.state!==(operation==="migrate"))fail("Estado final divergente.");
      return {output,catalog:after.catalog};
    });
    committed=true;
    await smoke(result.catalog,operation==="migrate");
    console.log(JSON.stringify({scope,operation,revision:result.catalog.revision,items:result.catalog.items.length,fingerprint:fingerprint(result.catalog),api:"legado e moderno verificados",committed:true}));
  }catch(error){
    if(committed)console.error("Transação confirmada; smoke público falhou. PAUSE edições e investigue antes de qualquer nova operação.");
    throw error;
  }finally{key.fill(0);await client.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{await main()}catch(e){
    console.error(e instanceof CutoverError?e.message:"Operação interrompida. Verifique acesso Atlas, rede, permissões, replica set e logs de status; não revele segredos.");
    process.exitCode=1;
  }
}
