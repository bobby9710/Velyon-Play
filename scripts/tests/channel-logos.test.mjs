import {test} from "node:test";
import assert from "node:assert/strict";
import {indexLogos,logoCandidates,channelLogoId} from "../channel-logos.ts";
const row=(channel,format,width,url,extra={})=>({channel,format,width,height:width,in_use:true,url,...extra});
test("logo ranking matches exact channel and feed; current SVG or high-resolution bitmap, no lookalike",()=>{
 const index=indexLogos([
  row("TVE.br","PNG",64,"https://test.invalid/small.png"),
  row("TVE.br","PNG",512,"https://test.invalid/hd.png"),
  row("TVE.br","SVG",512,"https://test.invalid/vector.svg"),
  row("TVE.br","SVG",512,"https://test.invalid/old.svg",{in_use:false}),
  row("TVE.br","PNG",512,"https://test.invalid/rs.png",{feed:"RS"}),
  row("TVE.br","SVG",512,"https://test.invalid/sp.svg",{feed:"SP"}),
  row("TVE2.br","SVG",512,"https://test.invalid/wrong.svg"),
  row("TVE.br","SVG",512,"http://test.invalid/insecure.svg"),
 ]);
 assert.deepEqual(logoCandidates(index,"tve.br"),["https://test.invalid/vector.svg","https://test.invalid/hd.png"]);
 assert.deepEqual(logoCandidates(index,"tve.br@rs"),["https://test.invalid/rs.png","https://test.invalid/vector.svg"]);
 assert.deepEqual(logoCandidates(index,"Missing.br"),[]);
 assert.deepEqual(logoCandidates(indexLogos([row("Big.br","PNG",64,"https://test.invalid/tiny.png"),row("Big.br","PNG",4096,"https://test.invalid/large.png")]),"big.br"),["https://test.invalid/large.png","https://test.invalid/tiny.png"]);
 assert.equal(channelLogoId("https://example.com"),undefined);
 assert.equal(channelLogoId("TVE.br@RS"),"tve.br@rs");
});
