import test from "node:test";
import assert from "node:assert/strict";
import {conversionArgs,validateConversion,mkvDeviceLimit,finishWebVtt} from "../../src/mkvPlan.ts";
const v={index:0,codec_type:"video",codec_name:"h264",pix_fmt:"yuv420p",width:1280,height:720,level:31};
const a={index:1,codec_type:"audio",codec_name:"ac3",channels:6,tags:{language:"por"}};
const s={index:2,codec_type:"subtitle",codec_name:"subrip",tags:{language:"por"}};
const input={streams:[v,a,s],format:{format_name:"matroska,webm",duration:"60"}};
const output={streams:[v,{...a,codec_name:"aac",profile:"LC",channels:6},{...s,codec_name:"mov_text"}],format:{format_name:"mov,mp4",duration:"60.1"}};
test("remux H264, converte áudio incompatível e mantém legendas de texto",()=>{
  const args=conversionArgs(input,"/in","/out",1000);
  assert.equal(args[args.indexOf("-c:v")+1],"copy");
  assert.equal(args[args.indexOf("-c:a:0")+1],"aac");
  assert.equal(args[args.indexOf("-c:s")+1],"mov_text");
  assert.deepEqual(args.filter((x,i)=>args[i-1]==="-map"),["0:0","0:1","0:2"]);
  assert.doesNotThrow(()=>validateConversion(input,output));
});
test("transcodifica VP9 e rejeita perda de faixa, idioma, duração e legenda gráfica",()=>{
  const args=conversionArgs({...input,streams:[{...v,codec_name:"vp9"},a,s]},"/in","/out",1000);
  assert.equal(args[args.indexOf("-c:v")+1],"libx264");
  assert.throws(()=>conversionArgs({...input,streams:[v,a,{...s,codec_name:"hdmv_pgs_subtitle"}]},"/in","/out",1000));
  assert.throws(()=>validateConversion(input,{...output,streams:[v]}));
  assert.throws(()=>validateConversion(input,{...output,streams:[v,{...output.streams[1],tags:{language:"eng"}},output.streams[2]]}));
  assert.throws(()=>validateConversion(input,{...output,format:{...output.format,duration:"10"}}));
  assert.equal(mkvDeviceLimit(16,true),256*1024**2);
  assert.equal(mkvDeviceLimit(8),1280*1024**2);
  assert.equal(mkvDeviceLimit(),512*1024**2);
});

test("legenda de texto final termina no instante original, sem permanecer até o fim do filme",()=>{
  const text="WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nTeste\n\n";
  assert.match(finishWebVtt(text,360),/00:00:03\.000 --> 00:06:00\.000\n\u200B/);
  assert.equal(finishWebVtt(text,3),text);
  assert.throws(()=>finishWebVtt("WEBVTT",3));
});

test("Smart Quality preserva 4K e rejeita resultado menor",()=>{
 const hi={...v,width:3840,height:2160,level:51};
 const src={...input,streams:[hi,a,s]};
 const dst={...output,streams:[hi,...output.streams.slice(1)]};
 const args=conversionArgs(src,"/in","/out",1000);
 assert.equal(args[args.indexOf("-c:v")+1],"copy");
 assert.doesNotThrow(()=>validateConversion(src,dst));
 assert.throws(()=>validateConversion(src,output));
 assert.ok(!conversionArgs({...src,streams:[{...hi,codec_name:"vp9"},a,s]},"/in","/out",1000).includes("-vf"));
});
