// Ignorable MP4 free box: bounded VTT index for clients without in-band support.
// The actual embedded subtitle tracks remain in the MP4.
const marker="VLYNSUB1";
export const subtitleTrailerLimit=2*1024*1024;
export type SubtitleTrailer={language:string;vtt:string}[];
export function subtitleTrailer(tracks:SubtitleTrailer){
  const payload=new TextEncoder().encode(JSON.stringify(tracks));
  if(payload.length>subtitleTrailerLimit)throw Error("As legendas excedem o índice de reprodução de 2 MiB.");
  const bytes=new Uint8Array(payload.length+20),view=new DataView(bytes.buffer);
  view.setUint32(0,bytes.length);bytes.set(new TextEncoder().encode("free"),4);
  bytes.set(payload,8);view.setUint32(bytes.length-12,bytes.length);
  bytes.set(new TextEncoder().encode(marker),bytes.length-8);
  return bytes;
}
export async function readSubtitleTrailer(size:number,read:(start:number,length:number)=>Promise<Uint8Array>):Promise<SubtitleTrailer|undefined>{
  if(size<20)return;
  const end=await read(size-12,12);
  if(end.length!==12||new TextDecoder().decode(end.subarray(4))!==marker)return;
  const length=new DataView(end.buffer,end.byteOffset,end.byteLength).getUint32(0);
  if(length<20||length>subtitleTrailerLimit+20||length>size)throw Error("Invalid subtitle trailer");
  const bytes=await read(size-length,length);
  if(bytes.length!==length||new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0)!==length||new TextDecoder().decode(bytes.subarray(4,8))!=="free")throw Error("Invalid subtitle box");
  const tracks=JSON.parse(new TextDecoder().decode(bytes.subarray(8,length-12)));
  if(!Array.isArray(tracks)||tracks.length>32||tracks.some(x=>!x||typeof x.language!=="string"||!(/^[a-z]{3}$/).test(x.language)||typeof x.vtt!=="string"||!x.vtt.startsWith("WEBVTT")))throw Error("Invalid subtitle tracks");
  return tracks;
}
