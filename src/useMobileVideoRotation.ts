import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { tvPlatform } from "./tvPlatform";

import { rotationForTilt, type VideoRotation } from "./videoRotation";

export function mobileVideoBrowser() {
  return !Capacitor.isNativePlatform() && !tvPlatform() &&
    (navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
}

/** A browser/webview can reject fullscreen/orientation requests or keep the
 * host activity in portrait. Rotate only our VOD surface in that case;
 * a real landscape viewport always takes precedence.
 */
export function useMobileVideoRotation(active:boolean) {
  const enabled = active && mobileVideoBrowser();
  const [portrait,setPortrait] = useState(()=>innerHeight>innerWidth);
  const [tilt,setTilt] = useState<VideoRotation>(0);
  const [manual,setManual] = useState<VideoRotation|null>(null);
  useEffect(()=>{
    if(!enabled){setTilt(0);setManual(null);return;}
    let current:VideoRotation=0;
    let pending:VideoRotation=0;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const reset=()=>{
      clearTimeout(timer);
      current=0;pending=0;setTilt(0);setManual(null);
    };
    const resize=()=>{
      const next=innerHeight>innerWidth;
      setPortrait(next);
      if(!next) reset();
    };
    const orientation=(event:DeviceOrientationEvent)=>{
      if(innerHeight<=innerWidth || document.visibilityState==="hidden")return;
      const next=rotationForTilt(event.beta,event.gamma,pending);
      if(next===pending)return;
      pending=next;
      clearTimeout(timer);
      if(next===current)return;
      // Give the OS time to rotate first, avoiding a double rotation.
      timer=setTimeout(()=>{
        if(innerHeight<=innerWidth || document.visibilityState==="hidden")return;
        current=pending;setTilt(current);
      },500);
    };
    const visibility=()=>{if(document.visibilityState==="hidden")reset();else resize();};
    resize();
    window.addEventListener("resize",resize);
    window.addEventListener("deviceorientation",orientation,{passive:true});
    document.addEventListener("visibilitychange",visibility);
    return()=>{clearTimeout(timer);window.removeEventListener("resize",resize);window.removeEventListener("deviceorientation",orientation);document.removeEventListener("visibilitychange",visibility);};
  },[enabled]);
  const rotation:VideoRotation=enabled&&portrait?(manual??tilt):0;
  // Some WebViews expose no sensor at all. The button works without sensor permissions.
  const toggle=()=>setManual(previous=>previous!==null?null:tilt===0?90:0);
  return {rotation,available:enabled&&portrait,manual:manual!==null,toggle};
}
