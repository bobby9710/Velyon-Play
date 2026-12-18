import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {games, makeRounds, roundsFor, makeMemory, makePuzzle, puzzleSize, pairsFor, speechWords, sequenceSize, gameProgressKey, validateGameProgress} from "../../src/kidsGamesData.ts";
import {accountStateKey,validateAccountValues,mergeAccountValues} from "../../src/accountStateData.ts";
for(let age=0;age<4;age++)test("age "+age+" valid activities and distinct correct choices",()=>{
  for(const [id] of games.filter(g=>!["speech","memory","music","puzzle"].includes(g[0]))){
    for(let repeat=0;repeat<20;repeat++){
      const rounds=makeRounds(id,age);
      assert.equal(rounds.length,roundsFor(age),id);
      for(const r of rounds){
        assert.ok(r.prompt.length);
        assert.equal(r.choices.filter(c=>c.label===r.answer).length,1);
        assert.equal(new Set(r.choices.map(c=>c.label)).size,r.choices.length);
        assert.equal(r.choices.length,age===0?3:4);
      }
    }
  }
  const memory=makeMemory(age);assert.equal(memory.length,pairsFor(age)*2);
  for(const c of memory)assert.equal(memory.filter(m=>m.art===c.art).length,2);
  const puzzle=makePuzzle(age);assert.equal(puzzle.length,puzzleSize(age)**2);assert.equal(new Set(puzzle).size,puzzle.length);assert.ok(puzzle.some((v,i)=>v!==i));
  assert.equal(speechWords(age).length,roundsFor(age));
  assert.equal(sequenceSize(age),age+2);
});
test("progress is profile-scoped, bounded, and combines concurrent achievements",()=>{
  const key="velyon-profile:12345678-1234-1234-1234-123456789abc:"+gameProgressKey;
  assert.equal(accountStateKey(gameProgressKey),false);
  assert.equal(accountStateKey(key),true);
  const local={[key]:JSON.stringify({"0:letters":3,"0:numbers":2})};
  const remote={[key]:JSON.stringify({"0:letters":1,"1:memory":3})};
  assert.deepEqual(JSON.parse(mergeAccountValues({},local,remote)[key]),{"0:letters":3,"0:numbers":2,"1:memory":3});
  assert.doesNotThrow(()=>validateAccountValues(local));
  for(const value of [{"0:letters":4},{"4:letters":2},{"0:unknown":3},[],null,{"0:numbers":"3"}])assert.throws(()=>validateGameProgress(value));
});

test("Faye narration covers every 3–4 year prompt and feedback",()=>{
  const expected=new Set(["Muito bem!", "Vamos tentar outra vez!", "Encontrou um par!", "Você montou o foguete!", "Parabéns! Você terminou a atividade.", "Encontre os pares!", "Monte o foguete!", "Toque as notas na mesma ordem!"]);
  for(const [game] of games)for(const r of makeRounds(game,0,()=>.42,true))expected.add(r.prompt);
  for(const word of speechWords(0,()=>.42,true))expected.add(word.label);
  const load=name=>JSON.parse(readFileSync(new URL("../../public/assets/kids-voice-"+name+".json",import.meta.url),"utf8"));
  const manifest=load("manifest");
  assert.equal(expected.size,76);
  assert.deepEqual(new Set(Object.keys(manifest)),expected);
  const packs=new Map();
  for(const text of expected){
    const id=manifest[text];assert.match(id,/^\d+$/);
    if(!packs.has(id))packs.set(id,load(id));
    const bytes=Buffer.from(packs.get(id)[text],"base64");
    assert.ok(bytes.length>1000,text);
    assert.ok(bytes.subarray(0,3).toString()==="ID3"||bytes[0]===255,text);
  }
});
