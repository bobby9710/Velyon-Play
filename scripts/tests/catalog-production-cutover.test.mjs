import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {backupKey,seal,unseal,fingerprint,guard,comparePublic,smoke} from "../catalog-production-cutover.mjs";
const catalog={version:1,revision:29,items:[{id:"fictional-1",kidsApproved:true},{id:"fictional-2"}],driveEdits:[{id:"private-fictitious"}],shelfOrder:["kids","films"],featuredIds:["fictional-1"]};
test("private encrypted backup round trip and tampering",()=>{
  const key=backupKey(randomBytes(32).toString("base64")),a=seal(catalog,key),b=seal(catalog,key);
  assert.notEqual(a.nonce,b.nonce);
  assert.ok(!JSON.stringify(a).includes("fictional-1"));
  assert.deepEqual(unseal(a,key),catalog);
  assert.throws(()=>unseal(a,randomBytes(32)));
  const changed=Buffer.from(a.ciphertext,"base64");changed[0]^=1;
  assert.throws(()=>unseal({...a,ciphertext:changed.toString("base64")},key));
  assert.throws(()=>backupKey("bad-key"));
});
test("fingerprint protects metadata, order and current revision before apply",()=>{
  const expected=fingerprint(catalog);
  guard({...catalog,items:[...catalog.items]},expected);
  assert.equal(fingerprint({b:1,a:2}),fingerprint({a:2,b:1}));
  for(const bad of [{...catalog,revision:30},{...catalog,items:[...catalog.items].reverse()},{...catalog,driveEdits:[]}])assert.throws(()=>guard(bad,expected),/divergente/);
  assert.throws(()=>guard(catalog,""),/divergente/);
});
test("public comparison respects private Drive projection and preserves all visible metadata",()=>{
  const {driveEdits,...pub}=catalog;
  comparePublic(catalog,pub);comparePublic(catalog,catalog);
  assert.throws(()=>comparePublic(catalog,{...pub,items:[]}),/diverge/);
  assert.throws(()=>comparePublic(catalog,{...catalog,driveEdits:[]}),/diverge/);
});
test("smoke verifies old clients and reconstructs modern pages with matching revision",async t=>{
  const {driveEdits,...pub}=catalog;
  const settings={shelfOrder:catalog.shelfOrder,featuredIds:catalog.featuredIds};
  let modern=false,bad=false;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    let data;
    if(url.endsWith("android-update.json"))data={version:"0.2.26"};
    else if(opts.headers.Accept==="application/json"||!modern)data=pub;
    else if(url.includes("cursor="))data={format:2,version:1,revision:bad?30:29,settings,items:[pub.items[1]],nextCursor:null};
    else data={format:2,version:1,revision:29,settings,items:[pub.items[0]],nextCursor:"cursor"};
    return new Response(JSON.stringify(data));
  });
  await smoke(catalog,false);
  modern=true;await smoke(catalog,true);
  bad=true;await assert.rejects(smoke(catalog,true),/divergente/);
});
