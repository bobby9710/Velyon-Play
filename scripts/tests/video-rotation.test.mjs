import {test} from "node:test";
import assert from "node:assert/strict";
import {rotationForTilt} from "../../src/videoRotation.ts";

test("sensor fallback recognizes both landscape directions and returns to portrait",()=>{
  assert.equal(rotationForTilt(5,80,0),-90);
  assert.equal(rotationForTilt(5,-80,0),90);
  assert.equal(rotationForTilt(80,0,-90),0);
  assert.equal(rotationForTilt(-80,0,90),0);
});
test("sensor hysteresis ignores diagonal jitter and missing sensor values",()=>{
  assert.equal(rotationForTilt(20,50,0),0);
  assert.equal(rotationForTilt(20,50,-90),-90);
  assert.equal(rotationForTilt(20,-50,90),90);
  assert.equal(rotationForTilt(null,80,0),0);
  assert.equal(rotationForTilt(0,null,90),90);
  assert.equal(rotationForTilt(NaN,80,0),0);
});
