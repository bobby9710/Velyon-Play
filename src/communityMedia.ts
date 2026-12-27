// A local video is sampled without uploading or reading its entire contents into memory.
export function inspectVideo(input:File|string,capture=true):Promise<{duration?:number;frame?:string}>{
  return new Promise(resolve=>{
    const video=document.createElement("video"),local=typeof input!=="string";
    const url=local?URL.createObjectURL(input):input;
    const canvas=document.createElement("canvas"),sample=document.createElement("canvas");
    let duration:number|undefined,best:string|undefined,score=-Infinity,done=false,index=0;
    let positions:number[]=[];
    const finish=()=>{
      if(done)return;done=true;clearTimeout(timer);
      video.onloadedmetadata=video.onloadeddata=video.onseeked=video.onerror=null;
      video.removeAttribute("src");video.load();if(local)URL.revokeObjectURL(url);resolve({duration,frame:best});
    };
    const timer=window.setTimeout(finish,8500);
    function seek():void{
      if(done)return;
      if(index>=positions.length)return finish();
      const next=positions[index++];
      if(Math.abs(video.currentTime-next)<.02&&video.readyState>=2)return grab();
      try{video.currentTime=next}catch{finish()}
    }
    function grab():void{
      if(done)return;
      try{
        const w=video.videoWidth,h=video.videoHeight;
        if(!w||!h)return seek();
        sample.width=64;sample.height=36;
        const small=sample.getContext("2d",{willReadFrequently:true})!;
        small.drawImage(video,0,0,64,36);
        const pixels=small.getImageData(0,0,64,36).data;
        let sum=0,squares=0,edges=0,black=0,white=0;const lum:number[]=[];
        for(let i=0;i<pixels.length;i+=4){const l=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];lum.push(l);sum+=l;squares+=l*l;if(l<20)black++;if(l>240)white++}
        for(let i=0;i<lum.length;i++){if(i%64)edges+=Math.abs(lum[i]-lum[i-1]);if(i>=64)edges+=Math.abs(lum[i]-lum[i-64])}
        const n=lum.length,mean=sum/n,contrast=Math.sqrt(Math.max(0,squares/n-mean*mean));
        const quality=contrast+edges/n*.7-55*(black+white)/n-Math.abs(mean-125)*.17;
        if(mean>=24&&mean<=232&&contrast>=9&&quality>score){
          const scale=Math.min(1,1280/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
          canvas.getContext("2d")!.drawImage(video,0,0,canvas.width,canvas.height);
          let frame=canvas.toDataURL("image/jpeg",.85);
          if(frame.length>460000)frame=canvas.toDataURL("image/jpeg",.65);
          if(frame.length<=460000&&frame.startsWith("data:image/jpeg;base64,")){score=quality;best=frame}
        }
      }catch{return finish()}
      seek();
    }
    video.preload="auto";video.muted=true;video.playsInline=true;if(!local)video.crossOrigin="anonymous";
    video.onloadedmetadata=()=>{
      const seconds=video.duration;
      if(Number.isFinite(seconds)&&seconds>0&&seconds<=86400)duration=Math.max(.1,Math.round(seconds/6)/10);
      if(!duration||!capture)return finish();
      positions=[.16,.32,.48,.64,.79].map(f=>Math.max(.01,Math.min(seconds-.05,seconds*f)));
      seek();
    };
    video.onseeked=grab;video.onerror=finish;video.src=url;
  });
}
