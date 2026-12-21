import {test} from "node:test";
import assert from "node:assert/strict";
import {adaptiveLiveFit} from "../../src/liveVideoFit.ts";

test("matching and near-matching TV proportions fill with at most 2% crop",()=>{
  assert.equal(adaptiveLiveFit(1920,1080,1280,720),"cover");
  assert.equal(adaptiveLiveFit(1280,720,1920,1090),"cover");
  assert.equal(adaptiveLiveFit(100,100,98,100),"cover");
  assert.equal(adaptiveLiveFit(100,100,97,100),"contain");
});
test("ultrawide mobile, portrait and legacy 4:3 retain the entire frame",()=>{
  for(const [w,h] of [[1536,691],[844,390],[390,844],[1024,768]]) {
    assert.equal(adaptiveLiveFit(1920,1080,w,h),"contain");
  }
  assert.equal(adaptiveLiveFit(640,480,1920,1080),"contain");
});
test("unknown video size never causes a zoom",()=>{
  for(const dims of [[0,1080,1920,1080],[1920,0,1920,1080],[1920,1080,0,1080],[NaN,1080,1920,1080],[Infinity,1080,1920,1080]]) {
    assert.equal(adaptiveLiveFit(...dims),"contain");
  }
});
