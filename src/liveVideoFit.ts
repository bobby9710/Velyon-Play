import {useLayoutEffect,useState,type RefObject} from "react";

export type VideoFit = "contain" | "cover";

// A near-match may lose at most 1% on each side of one dimension.
// A wider/taller screen must show the entire frame, including in-picture captions.
export const MAX_LIVE_CROP = 0.02;
export function adaptiveLiveFit(videoWidth:number,videoHeight:number,screenWidth:number,screenHeight:number):VideoFit {
  if (![videoWidth,videoHeight,screenWidth,screenHeight].every(n=>Number.isFinite(n)&&n>0)) return "contain";
  const videoRatio=videoWidth/videoHeight, screenRatio=screenWidth/screenHeight;
  const crop=1-Math.min(videoRatio/screenRatio,screenRatio/videoRatio);
  return crop<=MAX_LIVE_CROP+1e-9?"cover":"contain";
}

// Recalculate only when intrinsic video or viewport dimensions change.
export function useAdaptiveLiveFit(video:RefObject<HTMLVideoElement|null>,enabled:boolean,source:string|undefined,attempt:number):VideoFit {
  const [fit,setFit]=useState<VideoFit>("contain");
  useLayoutEffect(()=>{
    const node=video.current;
    setFit("contain");
    if(!enabled||!source||!node)return;
    let active=true;
    const update=()=>{
      if(active)setFit(adaptiveLiveFit(node.videoWidth,node.videoHeight,node.clientWidth,node.clientHeight));
    };
    const emptied=()=>{if(active)setFit("contain")};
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
  return fit;
}
