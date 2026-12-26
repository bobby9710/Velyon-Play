import {test} from "node:test";
import assert from "node:assert/strict";
import {smartLiveZoom,MAX_LIVE_CROP} from "../../src/liveVideoFit.ts";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test("Smart Fit uses uniform, progressive zoom and fills matching or near-matching screens",()=>{
  near(smartLiveZoom(1920,1080,1280,720),1);
  near(smartLiveZoom(1280,720,1920,1090),1090/1080);
  near(smartLiveZoom(100,100,98,100),100/98);
  near(smartLiveZoom(100,100,97,100),100/97);
  near(smartLiveZoom(100,100,95,100),100/95);
});
test("ultrawide, 4:3 and nonstandard channels reduce borders without exceeding crop cap",()=>{
  for(const [vw,vh,w,h] of [[1920,1080,1536,691],[1920,1080,844,390],[1920,1080,1024,768],[640,480,1920,1080]]) {
    const zoom=smartLiveZoom(vw,vh,w,h);
    near(zoom,1/(1-MAX_LIVE_CROP));
    assert.ok(zoom>1 && 1-1/zoom<=MAX_LIVE_CROP+1e-9);
  }
});
test("portrait playback and unknown sizes preserve the original fit",()=>{
  near(smartLiveZoom(1920,1080,390,844),1);
  near(smartLiveZoom(1080,1920,390,693),Math.max(390/693/(1080/1920),(1080/1920)/(390/693)));
  for(const dims of [[0,1080,1920,1080],[1920,0,1920,1080],[1920,1080,0,1080],[NaN,1080,1920,1080],[Infinity,1080,1920,1080]]) near(smartLiveZoom(...dims),1);
});
