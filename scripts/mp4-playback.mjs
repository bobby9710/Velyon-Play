// Read a bounded MP4 index without loading movie bytes. Offsets remain unchanged
// when an unselected audio trak is converted into a free box.
const MAX_INDEX=16*1024*1024;
function boxes(b,start=0,end=b.length){
  const list=[];
  while(start<end){
    if(end-start<8)throw Error("MP4 box truncated");
    let size=b.readUInt32BE(start),header=8;
    const type=b.toString("ascii",start+4,start+8);
    if(size===1){if(end-start<16)throw Error("MP4 box truncated");size=Number(b.readBigUInt64BE(start+8));header=16;}
    if(size===0)size=end-start;
    if(!Number.isSafeInteger(size)||size<header||start+size>end)throw Error("Invalid MP4 box");
    list.push({type,start,end:start+size,data:start+header});start+=size;
  }
  return list;
}
const children=(b,box)=>boxes(b,box.data,box.end);
const child=(b,box,type)=>children(b,box).find(x=>x.type===type);
function fullBoxVersion(b,box){if(box.end-box.data<4)throw Error("Invalid full box");return b[box.data];}
function parseTrack(b,trak,index){
  const tkhd=child(b,trak,"tkhd"),mdia=child(b,trak,"mdia");
  if(!tkhd||!mdia)return;
  const mdhd=child(b,mdia,"mdhd"),hdlr=child(b,mdia,"hdlr");
  if(!mdhd||!hdlr||hdlr.end-hdlr.data<12)return;
  const type=b.toString("ascii",hdlr.data+8,hdlr.data+12);
  const v=fullBoxVersion(b,mdhd),offset=mdhd.data+(v===1?32:20);
  if(v>1||offset+2>mdhd.end)throw Error("Invalid mdhd");
  const lang=b.readUInt16BE(offset);
  const language=String.fromCharCode(96+((lang>>10)&31),96+((lang>>5)&31),96+(lang&31));
  const tv=fullBoxVersion(b,tkhd),idOffset=tkhd.data+(tv===1?20:12);
  if(tv>1||idOffset+4>tkhd.end)throw Error("Invalid tkhd");
  return {index,trackId:b.readUInt32BE(idOffset),type,language:/^[a-z]{3}$/.test(language)?language:"und",typeOffset:trak.start+4,flagsOffset:tkhd.data+1,flags:Buffer.from(b.subarray(tkhd.data+1,tkhd.data+4))};
}
export async function readMp4Index(size,read){
  if(!Number.isSafeInteger(size)||size<8)throw Error("Invalid size");
  async function exact(start,length){if(start<0||length<0||start+length>size)throw Error("Invalid range");const b=Buffer.from(await read(start,length));if(b.length!==length)throw Error("Truncated range");return b;}
  let pos=0,moov;
  for(let i=0;i<128&&pos<size;i++){
    const h=await exact(pos,Math.min(16,size-pos));if(h.length<8)throw Error("Invalid header");
    let n=h.readUInt32BE(0),header=8;const type=h.toString("ascii",4,8);
    if(n===1){if(h.length<16)throw Error("Invalid extended size");n=Number(h.readBigUInt64BE(8));header=16;}
    if(n===0)n=size-pos;
    if(!Number.isSafeInteger(n)||n<header||pos+n>size)throw Error("Invalid box size");
    if(type==="moov"){if(moov||n>MAX_INDEX)throw Error("Unsupported MP4 index");moov={start:pos,bytes:await exact(pos,n)};break;}
    if(type==="moof")throw Error("Fragmented MP4 not supported");
    pos+=n;
  }
  if(!moov)throw Error("MP4 index not found");
  const b=moov.bytes,root=boxes(b)[0];
  if(child(b,root,"mvex"))throw Error("Fragmented MP4 not supported");
  const tracks=children(b,root).filter(x=>x.type==="trak").map((x,i)=>parseTrack(b,x,i)).filter(Boolean);
  if(!tracks.some(t=>t.type==="vide")||tracks.length>64)throw Error("Unsupported MP4 tracks");
  return {start:moov.start,tracks,bytes:b};
}
export function audioPatches(index,selected){
  const audio=index.tracks.filter(t=>t.type==="soun");
  if(!Number.isSafeInteger(selected)||selected<0||selected>=audio.length)throw Error("Unknown audio track");
  return audio.map((track,i)=>{
    if(i!==selected)return {offset:index.start+track.typeOffset,bytes:Buffer.from("free")};
    const flags=Buffer.from(track.flags);flags[2]|=3;
    return {offset:index.start+track.flagsOffset,bytes:flags};
  });
}
export function patchMp4Range(bytes,start,patches){
  const result=Buffer.from(bytes);
  for(const patch of patches){
    const from=Math.max(start,patch.offset),to=Math.min(start+result.length,patch.offset+patch.bytes.length);
    if(from<to)patch.bytes.copy(result,from-start,from-patch.offset,to-patch.offset);
  }
  return result;
}

// Plain-text subtitle samples only. Reject unsupported styles/graphic codecs;
// never mark an unsupported track as an empty successful result.
function table(b,box,width,max=100000){
  if(!box||box.end-box.data<8||fullBoxVersion(b,box)!==0)throw Error("Invalid sample table");
  const n=b.readUInt32BE(box.data+4);
  if(n>max||box.data+8+n*width!==box.end)throw Error("Invalid sample count");
  return Array.from({length:n},(_,i)=>box.data+8+i*width);
}
export async function readTextSubtitleTracks(index,size,read){
  const b=index.bytes,root=boxes(b)[0],traks=children(b,root).filter(x=>x.type==="trak");
  const result=[];
  let totalBytes=0,totalSamples=0;
  for(const track of index.tracks.filter(t=>["text","sbtl","subt","clcp"].includes(t.type))){
    const mdia=child(b,traks[track.index],"mdia"),mdhd=child(b,mdia,"mdhd"),minf=child(b,mdia,"minf");
    const stbl=minf&&child(b,minf,"stbl"),stsd=stbl&&child(b,stbl,"stsd");
    if(!stsd||stsd.end-stsd.data<8||b.readUInt32BE(stsd.data+4)!==1)throw Error("Unsupported subtitle descriptions");
    const entry=boxes(b,stsd.data+8,stsd.end)[0];
    if(!entry||!["wvtt","tx3g"].includes(entry.type))throw Error("Unsupported subtitle codec");
    const ticks=b.readUInt32BE(mdhd.data+(fullBoxVersion(b,mdhd)===1?20:12));
    if(!ticks)throw Error("Invalid subtitle timescale");
    // Edit lists with nontrivial shifts require a dedicated timeline mapper.
    const edts=child(b,traks[track.index],"edts"),elst=edts&&child(b,edts,"elst");
    if(elst){
      const version=fullBoxVersion(b,elst),count=b.readUInt32BE(elst.data+4);
      const mediaOffset=elst.data+8+(version===1?8:4);
      if(count!==1||version>1||mediaOffset+(version===1?8:4)>elst.end||(version===1?b.readBigInt64BE(mediaOffset)!==0n:b.readInt32BE(mediaOffset)!==0))throw Error("Unsupported subtitle edit list");
    }
    const stsz=child(b,stbl,"stsz");
    if(!stsz||stsz.end-stsz.data<12)throw Error("Invalid sample sizes");
    const fixed=b.readUInt32BE(stsz.data+4),count=b.readUInt32BE(stsz.data+8);
    totalSamples+=count;
    if(totalSamples>20000||(!fixed&&stsz.data+12+count*4!==stsz.end))throw Error("Too many subtitle samples");
    const sizes=Array.from({length:count},(_,i)=>fixed||b.readUInt32BE(stsz.data+12+i*4));
    totalBytes+=sizes.reduce((a,v)=>a+v,0);if(totalBytes>8*1024*1024)throw Error("Subtitle data too large");
    const stts=table(b,child(b,stbl,"stts"),8);
    const timing=[];let time=0;
    for(const p of stts){
      const n=b.readUInt32BE(p),d=b.readUInt32BE(p+4);if(timing.length+n>count)throw Error("Invalid subtitle timing");
      for(let i=0;i<n;i++){timing.push([time/ticks,(time+d)/ticks]);time+=d;}
    }
    if(timing.length!==count)throw Error("Missing subtitle timing");
    if(child(b,stbl,"ctts"))throw Error("Unsupported subtitle composition offsets");
    const stsc=table(b,child(b,stbl,"stsc"),12).map(p=>[b.readUInt32BE(p),b.readUInt32BE(p+4),b.readUInt32BE(p+8)]);
    const wide=child(b,stbl,"co64"),offsets=table(b,wide||child(b,stbl,"stco"),wide?8:4).map(p=>wide?Number(b.readBigUInt64BE(p)):b.readUInt32BE(p));
    if(!stsc.length||stsc[0][0]!==1||stsc.some((row,i)=>!row[1]||row[2]!==1||(i&&row[0]<=stsc[i-1][0])))throw Error("Invalid chunk map");
    let sample=0,k=0;const cues=[];
    for(let i=0;i<offsets.length;i++){
      while(k+1<stsc.length&&stsc[k+1][0]<=i+1)k++;
      let offset=offsets[i];
      for(let j=0;j<stsc[k][1];j++){
        if(sample>=count)throw Error("Invalid sample map");
        const n=sizes[sample],t=timing[sample++];
        if(!Number.isSafeInteger(offset)||offset<0||offset+n>size)throw Error("Invalid subtitle offset");
        if(n){
          const data=Buffer.from(await read(offset,n));if(data.length!==n)throw Error("Truncated subtitle");
          let texts=[];
          if(entry.type==="tx3g"){
            if(n<2||data.readUInt16BE(0)>n-2)throw Error("Invalid text sample");
            texts=[data.subarray(2,2+data.readUInt16BE(0)).toString("utf8")];
          }else{
            for(const cue of boxes(data).filter(x=>x.type==="vttc")){
              const payload=child(data,cue,"payl");if(payload)texts.push(data.toString("utf8",payload.data,payload.end));
            }
          }
          for(const text of texts)if(text&&t[1]>t[0])cues.push({start:t[0],end:t[1],text});
        }
        offset+=n;
      }
    }
    if(sample!==count)throw Error("Missing subtitle samples");
    result.push({language:track.language,cues});
  }
  return result;
}
