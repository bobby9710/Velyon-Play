import {useLayoutEffect,useState,type RefObject} from "react";

// Uniform scale from the original fitted frame. At most 8% of one dimension
// may be cropped (4% per edge); a portrait phone retains landscape broadcasts.
export const MAX_LIVE_CROP = 0.08;
export function smartLiveZoom(videoWidth:number,videoHeight:number,screenWidth:number,screenHeight:number):number {
  if (![videoWidth,videoHeight,screenWidth,screenHeight].every(n=>Number.isFinite(n)&&n>0)) return 1;
  const videoRatio=videoWidth/videoHeight, screenRatio=screenWidth/screenHeight;
  if (screenRatio<0.8 && videoRatio>1.2) return 1;
  const coverZoom=Math.max(videoRatio/screenRatio,screenRatio/videoRatio);
  return Math.min(coverZoom,1/(1-MAX_LIVE_CROP));
}

// Watch dimensions, not individual frames; no extra decoder or canvas readback.
export function useSmartLiveZoom(video:RefObject<HTMLVideoElement|null>,enabled:boolean,source:string|undefined,attempt:number):number {
  const [zoom,setZoom]=useState(1);
  useLayoutEffect(()=>{
    const node=video.current;
    setZoom(1);
    if(!enabled||!source||!node)return;
    let active=true;
    const update=()=>{
      if(active)setZoom(smartLiveZoom(node.videoWidth,node.videoHeight,node.clientWidth,node.clientHeight));
    };
    const emptied=()=>{if(active)setZoom(1)};
    node.addEventListener("loadedmetadata",update);
    node.addEventListener("resize",update);
    node.addEventListener("emptied",emptied);
    window.addEventListener("resize",update);
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(update):undefined;
    observer?.observe(node);
    update();
    return ()=>{
      active=false;
      observer?.disconnect();
      node.removeEventListener("loadedmetadata",update);
      node.removeEventListener("resize",update);
      node.removeEventListener("emptied",emptied);
      window.removeEventListener("resize",update);
    };
  },[video,enabled,source,attempt]);
  return zoom;
}
