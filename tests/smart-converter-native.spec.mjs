import {test,expect} from "@playwright/test";
import {execFileSync} from "node:child_process";
import {mkdirSync,writeFileSync,copyFileSync,statSync,readdirSync,rmSync} from "node:fs";
import path from "node:path";
test("conversor nativo prepara pasta de 1,9 GiB e mantém áudio 5.1, idiomas e legendas",async({},info)=>{
  test.setTimeout(180000);
  const root=info.outputPath("native-fixture"),src=path.join(root,"source"),dst=path.join(root,"output");
  mkdirSync(path.join(src,"Extras"),{recursive:true});
  try{
    const big=path.join(src,"Obra S01E01.mkv"),small=path.join(src,"Obra S01E02.mkv"),sub=path.join(root,"sub.srt");
    execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=green:s=320x180:r=10","-t","360","-c:v","libx264","-preset","ultrafast","-pix_fmt","yuv420p","-b:v","45M","-minrate","45M","-maxrate","45M","-bufsize","45M","-x264-params","nal-hrd=cbr","-level","4.2",big]);
    expect(statSync(big).size).toBeGreaterThan(1.8*1024**3);
    writeFileSync(sub,"1\n00:00:00,100 --> 00:00:01,800\nLegenda fictícia\n");
    execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","testsrc2=size=160x90:rate=10","-f","lavfi","-i","anullsrc=r=48000:cl=5.1","-f","lavfi","-i","sine=frequency=550","-i",sub,"-t","2","-map","0:v","-map","1:a","-map","2:a","-map","3:s","-c:v","libx264","-pix_fmt","yuv420p","-c:a","ac3","-metadata:s:a:0","language=por","-metadata:s:a:1","language=eng","-c:s","srt","-metadata:s:s:0","language=por",small]);
    copyFileSync(small,path.join(src,"Tutorial DNS fictício.mkv"));
    copyFileSync(small,path.join(src,"Extras","Extra.mkv"));
    writeFileSync(path.join(src,"LEIA-ME.txt"),"auxiliar");
    const log=execFileSync("python3",["public/tools/velyon-smart-converter.py",src,dst],{encoding:"utf8",timeout:120000});
    expect(log).toContain("2 preparados | 3 ignorados | 0 falhas");
    expect(readdirSync(dst).sort()).toEqual(["Obra S01E01.mp4","Obra S01E02.mp4"]);
    expect(statSync(path.join(dst,"Obra S01E01.mp4")).size).toBeGreaterThan(1.8*1024**3);
    const p=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",path.join(dst,"Obra S01E02.mp4")]));
    expect(p.streams.map(x=>x.codec_name)).toEqual(["h264","aac","aac","mov_text"]);
    expect(p.streams[1].channels).toBe(6);
    expect(p.streams.slice(1).map(x=>x.tags.language)).toEqual(["por","eng","por"]);
    expect(statSync(big).size).toBeGreaterThan(1.8*1024**3);
    execFileSync("ffmpeg",["-v","error","-xerror","-i",path.join(dst,"Obra S01E02.mp4"),"-map","0:v","-map","0:a","-f","null","-"]);
  }finally{rmSync(root,{recursive:true,force:true})}
});
