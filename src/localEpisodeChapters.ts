import {recognizeChapters,type Chapter} from "./episodeRecognition.ts";
import type {EpisodeCues} from "./episodeCues.ts";
const maxMetadata=8*1024*1024;
type ChapterSource={size:number;read:(start:number,end:number)=>Promise<Uint8Array>};
const read=(file:ChapterSource,offset:number,length:number)=>file.read(offset,Math.min(file.size,offset+length));
const utf8=new TextDecoder();
function uint(bytes:Uint8Array,start:number,end:number){let value=0;for(let i=start;i<end;i++)value=value*256+bytes[i];return Number.isSafeInteger(value)?value:NaN}
function vint(b:Uint8Array,o:number,id=false){
 if(o>=b.length||!b[o])return;
 let n=1,mask=128;while(!(b[o]&mask)&&n<8){n++;mask>>=1}
 if(o+n>b.length||id&&n>4)return;
 let value=id?b[o]:b[o]&~mask,unknown=!id&&value===mask-1;
 for(let i=1;i<n;i++){value=value*256+b[o+i];unknown=unknown&&b[o+i]===255}
 if(!unknown&&!Number.isSafeInteger(value))return;
 return {value:unknown?Infinity:value,n};
}
function ebmlHeader(b:Uint8Array,o=0){const id=vint(b,o,true);if(!id)return;const sz=vint(b,o+id.n);if(!sz)return;return {id:id.value,start:o+id.n+sz.n,size:sz.value}}
function elements(b:Uint8Array,start=0,end=b.length){
 const out:{id:number;start:number;end:number}[]=[];
 for(let o=start;o<end&&out.length<2000;){const h=ebmlHeader(b,o);if(!h||!Number.isFinite(h.size)||h.start+h.size>end)break;out.push({id:h.id,start:h.start,end:h.start+h.size});o=h.start+h.size}
 return out;
}
async function mkv(file:ChapterSource){
 let pos=0,segment=0,chapterAt:number|undefined,infoAt:number|undefined;
 for(let i=0;i<8&&pos<file.size;i++){const h=ebmlHeader(await read(file,pos,16));if(!h)return;if(h.id===0x18538067){segment=pos+h.start;break}if(!Number.isFinite(h.size))return;pos+=h.start+h.size}
 if(!segment)return;
 pos=segment;
 for(let count=0;count<128&&pos<file.size;count++){
  const h=ebmlHeader(await read(file,pos,16));if(!h)break;
  if(h.id===0x1043a770)chapterAt=pos;
  if(h.id===0x1549a966)infoAt=pos;
  if(h.id===0x114d9b74&&h.size<=maxMetadata){
   const bytes=await read(file,pos+h.start,h.size);
   for(const entry of elements(bytes).filter(x=>x.id===0x4dbb)){
    const fields=elements(bytes,entry.start,entry.end);
    const id=fields.find(x=>x.id===0x53ab),off=fields.find(x=>x.id===0x53ac);if(!id||!off)continue;
    const code=uint(bytes,id.start,id.end),offset=uint(bytes,off.start,off.end)+segment;
    if(offset<segment||offset>=file.size||!Number.isSafeInteger(offset))continue;
    if(code===0x1043a770)chapterAt=offset;if(code===0x1549a966)infoAt=offset;
   }
  }
  if(chapterAt!==undefined&&infoAt!==undefined)break;
  if(!Number.isFinite(h.size)||pos+h.start+h.size>file.size)break;pos+=h.start+h.size;
 }
 if(chapterAt===undefined||infoAt===undefined)return;
 const payload=async(offset:number,id:number)=>{const h=ebmlHeader(await read(file,offset,16));if(!h||h.id!==id||h.size>maxMetadata||offset+h.start+h.size>file.size)return;return read(file,offset+h.start,h.size)};
 const info=await payload(infoAt,0x1549a966),chapters=await payload(chapterAt,0x1043a770);if(!info||!chapters)return;
 const fields=elements(info),scaleField=fields.find(x=>x.id===0x2ad7b1),durationField=fields.find(x=>x.id===0x4489);
 if(!durationField)return;
 const scale=scaleField?uint(info,scaleField.start,scaleField.end):1000000;
 const view=new DataView(info.buffer,info.byteOffset,info.byteLength),length=durationField.end-durationField.start;
 const duration=(length===4?view.getFloat32(durationField.start):length===8?view.getFloat64(durationField.start):NaN)*scale/1e9;
 const editions=elements(chapters).filter(x=>x.id===0x45b9);if(editions.length!==1)return; // ambiguity: ordered/alternate editions are not ordinary linear playback
 const entries=elements(chapters,editions[0].start,editions[0].end);
 if(entries.some(x=>x.id===0x45dd&&uint(chapters,x.start,x.end)!==0))return;
 const result:{start:number;end?:number;title:string}[]=[];
 for(const atom of entries.filter(x=>x.id===0xb6)){
  const f=elements(chapters,atom.start,atom.end);
  if(f.some(x=>x.id===0xb6||x.id===0x6e67||x.id===0x6ebc))return;
  const start=f.find(x=>x.id===0x91),end=f.find(x=>x.id===0x92),display=f.find(x=>x.id===0x80);
  if(!start)return;
  const title=display?elements(chapters,display.start,display.end).find(x=>x.id===0x85):undefined;
  result.push({start:uint(chapters,start.start,start.end)/1e9,end:end?uint(chapters,end.start,end.end)/1e9:undefined,title:title?utf8.decode(chapters.subarray(title.start,title.end)):""});
 }
 return finalize(result,duration);
}
function finalize(rows:{start:number;end?:number;title:string}[],duration:number){
 if(!Number.isFinite(duration)||duration<60||duration>86400)return;
 rows.sort((a,b)=>a.start-b.start);
 const chapters:Chapter[]=rows.map((r,i)=>({...r,end:r.end??rows[i+1]?.start??duration}));
 return {chapters,duration};
}
function boxes(b:Uint8Array,start=0,end=b.length){
 const result:{type:string;start:number;end:number}[]=[];
 for(let o=start;o+8<=end&&result.length<2000;){
  let n=uint(b,o,o+4),header=8;const type=utf8.decode(b.subarray(o+4,o+8));
  if(n===1&&o+16<=end){n=uint(b,o+8,o+16);header=16}
  if(n===0)n=end-o;if(!Number.isSafeInteger(n)||n<header||o+n>end)break;
  result.push({type,start:o+header,end:o+n});o+=n;
 }return result;
}
async function mp4(file:ChapterSource){
 let offset=0;
 for(let i=0;i<128&&offset+8<=file.size;i++){
  const head=await read(file,offset,16);let size=uint(head,0,4),header=8;
  const type=utf8.decode(head.subarray(4,8));
  if(size===1){size=uint(head,8,16);header=16}
  if(size===0)size=file.size-offset;
  if(!Number.isSafeInteger(size)||size<header||offset+size>file.size)return;
  if(type==="moov"){
   if(size>maxMetadata)return;
   const bytes=await read(file,offset+header,size-header),top=boxes(bytes),mvhd=top.find(x=>x.type==="mvhd"),udta=top.find(x=>x.type==="udta");
   if(!mvhd||!udta||mvhd.end-mvhd.start<32)return;
   const version=bytes[mvhd.start],p=mvhd.start+(version===0?12:version===1?20:100000);
   if(p+12>mvhd.end)return;
   const duration=uint(bytes,p+4,p+(version===0?8:12))/uint(bytes,p,p+4);
   const chpl=boxes(bytes,udta.start,udta.end).find(x=>x.type==="chpl");if(!chpl||chpl.end-chpl.start<9||bytes[chpl.start]!==1)return;
   let at=chpl.start+8;const count=bytes[at++],rows=[];
   for(let j=0;j<count;j++){if(at+9>chpl.end)return;const start=uint(bytes,at,at+8)/1e7;at+=8;const n=bytes[at++];if(at+n>chpl.end)return;rows.push({start,title:utf8.decode(bytes.subarray(at,at+n))});at+=n}
   return finalize(rows,duration);
  }offset+=size;
 }
}
/** Read only container metadata from a user-selected local file, never decode or upload it. */
export async function identifySourceChapters(file:ChapterSource):Promise<EpisodeCues>{
 try{const head=await read(file,0,12);const parsed=head[0]===0x1a&&head[1]===0x45&&head[2]===0xdf&&head[3]===0xa3?await mkv(file):await mp4(file);return parsed?recognizeChapters(parsed.chapters,parsed.duration):{}}catch{return {}}
}

export function identifyLocalChapters(file:Blob){return identifySourceChapters({size:file.size,read:async(start,end)=>new Uint8Array(await file.slice(start,end).arrayBuffer())})}
