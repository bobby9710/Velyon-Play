import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {readMp4Index,audioPatches,patchMp4Range} from "../mp4-playback.mjs";
const ffmpeg=()=>{try{execFileSync("ffmpeg",["-version"],{stdio:"ignore"});return true}catch{return false}};
test("MP4 virtual audio selection preserves offsets and decodes each distinct track",{skip:!ffmpeg()},async()=>{
  const dir=mkdtempSync(join(tmpdir(),"velyon-audio-"));
  try{
    const source=join(dir,"original.mp4");
    execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","color=s=160x90:r=10","-f","lavfi","-i","sine=frequency=440","-f","lavfi","-i","sine=frequency=880","-t","2","-map","0:v","-map","1:a","-map","2:a","-c:v","libx264","-c:a","aac","-metadata:s:a:0","language=por","-metadata:s:a:1","language=eng",source]);
    const original=readFileSync(source),index=await readMp4Index(original.length,async(start,n)=>original.subarray(start,start+n));
    assert.deepEqual(index.tracks.filter(t=>t.type==="soun").map(t=>t.language),["por","eng"]);
    for(const selected of [0,1]){
      const patches=audioPatches(index,selected),parts=[];
      for(let i=0;i<original.length;i+=17)parts.push(patchMp4Range(original.subarray(i,i+17),i,patches));
      const result=Buffer.concat(parts),target=join(dir,selected+".mp4");assert.equal(result.length,original.length);writeFileSync(target,result);
      const streams=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",target])).streams;
      assert.deepEqual(streams.map(s=>s.codec_type),["video","audio"]);assert.equal(streams[1].tags.language,selected?"eng":"por");
      const pcm=execFileSync("ffmpeg",["-v","error","-i",target,"-map","0:a","-f","s16le","-ac","1","-ar","8000","-"]);
      let crossings=0;for(let i=2;i<pcm.length;i+=2)if(pcm.readInt16LE(i-2)<0&&pcm.readInt16LE(i)>=0)crossings++;
      const hz=crossings/(pcm.length/16000);assert.ok(Math.abs(hz-(selected?880:440))<15,hz);
    }
    assert.throws(()=>audioPatches(index,2));
  }finally{rmSync(dir,{recursive:true,force:true})}
});
test("malformed range and oversized box are rejected",async()=>{
  await assert.rejects(readMp4Index(32,async()=>Buffer.alloc(0)));
  const b=Buffer.alloc(16);b.writeUInt32BE(1000);b.write("moov",4);
  await assert.rejects(readMp4Index(b.length,async(s,n)=>b.subarray(s,s+n)));
});
test("MP4 subtitle extraction retains language, text and cue timing",{skip:!ffmpeg()},async()=>{
  const {readTextSubtitleTracks}=await import("../mp4-playback.mjs");
  const dir=mkdtempSync(join(tmpdir(),"velyon-sub-"));
  try{
    const source=join(dir,"source.mp4"),pt=join(dir,"pt.srt"),en=join(dir,"en.srt");
    writeFileSync(pt,"1\n00:00:00,500 --> 00:00:01,750\nLegenda fictícia\n");writeFileSync(en,"1\n00:00:00,500 --> 00:00:01,750\nEnglish fixture\n");
    execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","color=s=160x90:r=10","-i",pt,"-i",en,"-t","2","-map","0:v","-map","1:s","-map","2:s","-c:v","libx264","-c:s","mov_text","-metadata:s:s:0","language=por","-metadata:s:s:1","language=eng",source]);
    const bytes=readFileSync(source),read=async(s,n)=>bytes.subarray(s,s+n);
    const index=await readMp4Index(bytes.length,read);
    const subs=await readTextSubtitleTracks(index,bytes.length,read);
    assert.deepEqual(subs,[{language:"por",cues:[{start:.5,end:1.75,text:"Legenda fictícia"}]},{language:"eng",cues:[{start:.5,end:1.75,text:"English fixture"}]}]);
  }finally{rmSync(dir,{recursive:true,force:true})}
});
test("WebVTT emitted by the incremental converter keeps both languages and active cues",{skip:!ffmpeg()},async()=>{
  const {Input,FilePathSource,FilePathTarget,MP4,Mp4OutputFormat,Output,Conversion,TextSubtitleSource}=await import("mediabunny");
  const {readTextSubtitleTracks}=await import("../mp4-playback.mjs");
  const dir=mkdtempSync(join(tmpdir(),"velyon-wvtt-"));
  let input;
  try{
    const source=join(dir,"source.mp4"),target=join(dir,"target.mp4");
    execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","color=s=160x90:r=10","-t","3","-c:v","libx264",source]);
    input=new Input({source:new FilePathSource(source),formats:[MP4]});
    const output=new Output({format:new Mp4OutputFormat({fastStart:false}),target:new FilePathTarget(target)});
    const converter=await Conversion.init({input,output,composable:true,copy:{mode:"forced"}});
    const tracks=["por","eng"].map(language=>{const source=new TextSubtitleSource("webvtt");output.addSubtitleTrack(source,{languageCode:language});return source;});
    await output.start();
    await Promise.all([converter.execute(),...tracks.map(async(track,i)=>{await track.add("WEBVTT\n\n00:00:00.500 --> 00:00:01.750\n"+(i?"English fixture":"Legenda fictícia")+"\n\n00:00:01.750 --> 00:00:03.000\n\u200b\n");track.close();})]);
    await output.finalize();
    const bytes=readFileSync(target),read=async(s,n)=>bytes.subarray(s,s+n);
    const index=await readMp4Index(bytes.length,read),subs=await readTextSubtitleTracks(index,bytes.length,read);
    assert.deepEqual(subs.map(s=>({language:s.language,cues:s.cues.filter(c=>c.text!=="\u200b")})),[{language:"por",cues:[{start:.5,end:1.75,text:"Legenda fictícia"}]},{language:"eng",cues:[{start:.5,end:1.75,text:"English fixture"}]}]);
  }finally{input?.dispose();rmSync(dir,{recursive:true,force:true})}
});
test("subtitle trailer takes two reads regardless of cue count, and fails closed when invalid",async()=>{
  const {subtitleTrailer,readSubtitleTrailer}=await import("../../src/subtitleTrailer.ts");
  const tracks=[{language:"por",vtt:"WEBVTT\n\n00:00:00.500 --> 00:00:01.750\nLegenda\n"}];
  const b=Buffer.concat([Buffer.alloc(1024),subtitleTrailer(tracks)]);
  let reads=0;
  assert.deepEqual(await readSubtitleTrailer(b.length,async(s,n)=>{reads++;return b.subarray(s,s+n)}),tracks);
  assert.equal(reads,2);
  b.writeUInt32BE(2147483647,b.length-12);
  await assert.rejects(readSubtitleTrailer(b.length,async(s,n)=>b.subarray(s,s+n)));
});
test("managed playback rejects production, disabled preview, cross-site and unpublished files before requesting Drive",async()=>{
  const {communityPlayback}=await import("../community-playback.ts");
  const old=process.env.VELYON_MANAGED_PLAYBACK;
  const res={statusCode:200,status(n){this.statusCode=n;return this},end(){return this}};
  const calls=[];
  const db={collection(name){calls.push(name);return {findOne(filter){calls.push(filter);return null}}}};
  try{
    process.env.VELYON_MANAGED_PLAYBACK="1";
    const req={method:"GET",headers:{},query:{}};
    await communityPlayback(db,req,res,"production","fixture12345");assert.equal(res.statusCode,404);assert.equal(calls.length,0);
    delete process.env.VELYON_MANAGED_PLAYBACK;
    await communityPlayback(db,req,res,"preview","fixture12345");assert.equal(res.statusCode,404);assert.equal(calls.length,0);
    process.env.VELYON_MANAGED_PLAYBACK="1";
    await communityPlayback(db,{...req,headers:{"sec-fetch-site":"cross-site"}},res,"preview","fixture12345");assert.equal(res.statusCode,403);assert.equal(calls.length,0);
    await communityPlayback(db,req,res,"preview","fixture12345");assert.equal(res.statusCode,404);
    assert.deepEqual(calls,["community_submissions",{environment:"preview",status:"Aprovado",authorized:true,"managed.file":"fixture12345","draft.url":"https://drive.google.com/file/d/fixture12345/preview"}]);
  }finally{if(old===undefined)delete process.env.VELYON_MANAGED_PLAYBACK;else process.env.VELYON_MANAGED_PLAYBACK=old;}
});
