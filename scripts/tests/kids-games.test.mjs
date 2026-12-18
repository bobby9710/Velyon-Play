import {test} from "node:test";
import assert from "node:assert/strict";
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
