import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";

const [source, destination] = process.argv.slice(2);
if (!source || !destination) {
  console.error("Uso: node scripts/package-hls.mjs video-local.mp4 caminho-da-saida");
  process.exit(1);
}

const output = resolve(destination);
mkdirSync(dirname(output), { recursive: true });
const staging = mkdtempSync(output + "-");
try {
  const identify = spawnSync("ffprobe", ["-v","error","-show_entries","stream=codec_type,height",
    "-of","json",resolve(source)], {encoding:"utf8"});
  if (identify.status !== 0 || !identify.stdout) throw new Error("Não foi possível abrir a mídia local.");
  const streams = JSON.parse(identify.stdout).streams;
  const height = streams.find(stream => stream.codec_type === "video")?.height;
  if (!height) throw new Error("O arquivo precisa conter imagem.");
  const audio = streams.some(stream => stream.codec_type === "audio");
  const renditions = [{height:360,bitrate:800},{height:720,bitrate:2500}]
    .filter(rendition => rendition.height <= height);
  if (!renditions.length) renditions.push({height:Math.floor(height / 2) * 2, bitrate:500});

  const mappings = renditions.flatMap(() => audio ? ["-map","0:v:0","-map","0:a:0"] : ["-map","0:v:0"]);
  const video = renditions.flatMap((rendition,i) => [
    "-filter:v:"+i, "scale=-2:"+rendition.height,
    "-b:v:"+i, rendition.bitrate+"k",
  ]);
  const variantMap = renditions.map((_,i)=>"v:"+i+(audio?",a:"+i:"")).join(" ");
  const result = spawnSync("ffmpeg",[
    "-nostdin","-hide_banner","-loglevel","error","-i",resolve(source),...mappings,...video,
    "-c:v","libx264","-pix_fmt","yuv420p","-force_key_frames","expr:gte(t,n_forced*4)",
    ...(audio?["-c:a","aac","-b:a","128k","-ac","2"]:[]),
    "-f","hls","-hls_time","4","-hls_playlist_type","vod","-hls_flags","independent_segments",
    "-master_pl_name","master.m3u8","-var_stream_map",variantMap,
    "-hls_segment_filename","segmento-%v-%05d.ts","qualidade-%v.m3u8",
  ],{cwd:staging,stdio:"inherit"});
  if (result.status !== 0) throw new Error("Não foi possível preparar as versões HLS.");
  // Reserve the destination atomically and never replace a directory with published media.
  mkdirSync(output);
  try { renameSync(staging,output); }
  catch(error) { rmSync(output); throw error; }
  console.log("HLS pronto em " + output);
} finally {
  rmSync(staging,{recursive:true,force:true});
}
