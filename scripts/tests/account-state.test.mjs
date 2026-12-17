import {test} from "node:test";
import assert from "node:assert/strict";
import {mergeAccountValues,validateAccountValues,accountStateKey} from "../../src/accountStateData.ts";
import {findCharacters,characterFor} from "../../src/profileCharacters.ts";
const id="12345678-1234-1234-1234-123456789abc", id2="22345678-1234-1234-1234-123456789abc";
const roster="velyon-profiles", age="kids-shorts-age:"+id;
const kid={id,name:"Kids",kids:true,avatar:{characterId:"velyon-0-0-0"}}, adult={id:id2,name:"Ana",avatar:"rosa"};
test("migration preserves existing cloud preferences and uploads missing Kids profile",()=>{
  const local={[roster]:JSON.stringify([kid]),[age]:"3","velyon-auto-advance":"on"};
  const cloud={"velyon-auto-advance":"off"};
  const result=mergeAccountValues(null,local,cloud);
  assert.equal(result[age],"3");assert.equal(result["velyon-auto-advance"],"off");assert.deepEqual(JSON.parse(result[roster]),[kid]);
});
test("concurrent profiles merge by ID; duplicate Kids never created",()=>{
  const a={[roster]:JSON.stringify([kid])}, b={[roster]:JSON.stringify([adult,{...kid,id:"32345678-1234-1234-1234-123456789abc"}])};
  const result=mergeAccountValues({},a,b);
  assert.equal(JSON.parse(result[roster]).length,2);
  assert.equal(JSON.parse(result[roster]).filter(p=>p.kids).length,1);
});
test("remote modifications preserved unless local field changed, deletion propagated",()=>{
  const key="velyon-profile:"+id+":velyon-progress-123";
  assert.deepEqual(mergeAccountValues({[key]:"12",[age]:"0"},{[age]:"0"},{[key]:"14",[age]:"2"}),{[age]:"2"});
});
test("state rejects arbitrary keys, plaintext PIN, invalid ages and unsafe avatar IDs",()=>{
  for(const data of [{"velyon-kids-pin":"1234"},{[age]:"4"},{"velyon-account:other:velyon-profiles":"[]"},{[roster]:JSON.stringify([{...kid,avatar:{characterId:"https://evil.example"}}])}])assert.throws(()=>validateAccountValues(data));
  assert.equal(accountStateKey("velyon-auth-token"),false);
  assert.doesNotThrow(()=>validateAccountValues({"velyon-track-subtitle":'"off"'}));
});
test("real character portraits are distinct, safe for Kids selection and legacy IDs remain valid",()=>{
  const normal=findCharacters("Todos",""), kids=findCharacters("Todos","",true);
  assert.ok(normal.length>=200);
  assert.ok(kids.length>=100);
  assert.equal(new Set(normal.map(a=>a.id)).size,normal.length);
  assert.equal(new Set(normal.map(a=>a.portrait)).size,normal.length);
  assert.ok(normal.every(a=>a.portrait&&!a.legacy));
  assert.ok(kids.every(a=>a.kids&&a.category!=="Séries"&&a.category!=="Doramas"));
  assert.ok(normal.filter(a=>a.source).every(a=>/^https:\/\/static\.tvmaze\.com\/uploads\/images\/medium_portrait\/\d+\/\d+\.jpg$/.test(a.portrait)&&a.source.startsWith("https://www.tvmaze.com/characters/")));
  assert.ok(characterFor("velyon-0-0-0",true)?.legacy);
  assert.ok(!normal.some(a=>a.id.startsWith("velyon-")));
  assert.equal(characterFor("eleven",true),undefined);
  assert.ok(findCharacters("Desenhos","Bob Esponja",true).some(a=>a.name==="Bob Esponja"));
  assert.equal(findCharacters("Todos","Kakashi").length,1);
  assert.equal(findCharacters("Todos","Pikachu").length,1);
});
test("duplicate Kids IDs retain the canonical account profile and recover missing age",()=>{
  const remote={[roster]:JSON.stringify([{...kid,id:id2}])};
  const result=mergeAccountValues(null,{[roster]:JSON.stringify([kid]),[age]:"3"},remote);
  assert.equal(JSON.parse(result[roster])[0].id,id2);
  assert.equal(result["kids-shorts-age:"+id2],"3");
});
