import assert from "node:assert/strict";
import {test} from "node:test";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,readFile,stat,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {MongoClient} from "mongodb";
import {CatalogStore} from "../catalog-store.ts";
import {parseSharedCatalog} from "../../src/sharedCatalog.ts";
import {catalogDelta} from "../../src/catalogProtocol.ts";
const exec=promisify(execFile);
const uri=process.env.VELYON_TEST_MONGO_URI;
test("Migration CLI: explicit confirmation, dry run, export, idempotence, latest revision rollback", {skip:!uri,timeout:120000},async()=>{
  // The CLI always uses velyon_play; only the dedicated ephemeral CI container
  // is permitted, and the database must be empty before seeding anything.
  assert.equal(uri,"mongodb://127.0.0.1:27817/?replicaSet=velyon_fixture&directConnection=true");
  const client=new MongoClient(uri,{ignoreUndefined:true,serverSelectionTimeoutMS:10000});
  const db=client.db("velyon_play"),scope="catalog-development";
  const dir=await mkdtemp(join(tmpdir(),"velyon-catalog-fixture-"));
  let seeded=false;
  const out=join(dir,"backup.json");
  const original=parseSharedCatalog({version:1,revision:5,items:Array.from({length:500},(_,i)=>({
    id:"shared-cli-"+i,title:"Filme fictício "+i,kind:"Filme",genre:"Animação",
    description:"Sinopse de teste",stream:"https://example.invalid/cli/"+i+".mp4",sourcePage:"https://example.invalid/cli/"+i+".mp4",
    image:"https://example.invalid/cli/"+i+".jpg",license:"Fixture",kidsApproved:i===0,metadataSources:["TMDB"],
  })),featuredIds:["shared-cli-0"],hiddenShelves:["Música"]});
  const invoke=async(mode,...args)=>{
    const result=await exec(process.execPath,["scripts/migrate-catalog-v2.mjs","--scope",scope,"--mode",mode,...args],
      {env:{...process.env,VELYON_CATALOG_MIGRATION_URI:uri},timeout:30000});
    return JSON.parse(result.stdout);
  };
  try{
    assert.deepEqual(await db.listCollections().toArray(),[],"Refusing to use a non-empty database");
    await db.collection("shared_catalogs").insertOne({...original,_id:scope});seeded=true;
    await assert.rejects(invoke("apply"),/confirme explicitamente/);
    const dry=await invoke("dry-run");
    assert.equal(dry.items,500);assert.equal(dry.apply,false);
    assert.equal(await db.collection("shared_catalog_v2_state").countDocuments(),0);
    assert.equal((await db.collection("shared_catalogs").findOne({_id:scope})).migrated,undefined);
    const backup=await invoke("export","--out",out);
    assert.equal(backup.revision,5);assert.equal((await stat(out)).mode&0o777,0o600);
    assert.deepEqual(JSON.parse(await readFile(out,"utf8")),JSON.parse(JSON.stringify(original)));
    await assert.rejects(invoke("export","--out",out));
    assert.equal((await invoke("apply","--confirm",scope)).items,500);
    assert.equal((await invoke("apply","--confirm",scope)).alreadyMigrated,true);
    const store=new CatalogStore(client,db,scope);
    assert.equal(await db.collection("shared_catalog_v2_entries").countDocuments({scope}),500);
    const changed=parseSharedCatalog({...original,items:original.items.map((v,i)=>i===499?{...v,kidsApproved:true,title:"Último título atualizado"}:v)});
    await store.transaction(s=>store.mutate(s,catalogDelta(original,changed),true));
    assert.equal((await invoke("rollback-dry-run")).revision,7);
    assert.equal(await db.collection("shared_catalog_v2_state").countDocuments(),1);
    await assert.rejects(invoke("rollback","--confirm","catalog-production"),/confirme explicitamente/);
    assert.equal((await invoke("rollback","--confirm",scope)).revision,7);
    assert.equal(await db.collection("shared_catalog_v2_entries").countDocuments({scope}),0);
    const restored=(await store.transaction(s=>store.read(s))).catalog;
    assert.deepEqual(JSON.parse(JSON.stringify(restored)),JSON.parse(JSON.stringify({...changed,revision:7})));
    console.log("CLI: 500 entries, backup private, confirmation required, migration and latest rollback verified.");
  }finally{
    if(seeded)await db.dropDatabase();
    await client.close();await rm(dir,{recursive:true,force:true});
  }
});
