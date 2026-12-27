import {useLayoutEffect,useRef,type PointerEvent} from "react";

type Point={x:number;y:number};
export function useDockDrag(position:{current:Point|null}) {
  const handle=useRef<HTMLButtonElement>(null);
  const drag=useRef<{id:number;dx:number;dy:number}|null>(null);
  function place(x:number,y:number,restore=false) {
    const dock=handle.current?.closest<HTMLElement>(".music-dock");
    if(!dock)return;
    const rect=dock.getBoundingClientRect();
    const inset=getComputedStyle(dock);
    const gap=(side:string)=>parseFloat(inset.getPropertyValue("--dock-"+side))||6;
    const width=Math.max(0,document.documentElement.clientWidth-rect.width-gap("right")-gap("left"));
    const height=Math.max(0,window.innerHeight-rect.height-gap("bottom")-gap("top"));
    if(restore){
      x=gap("left")+x*width;
      y=gap("top")+y*height;
    }else{
      x=Math.max(gap("left"),Math.min(x,gap("left")+width));
      y=Math.max(gap("top"),Math.min(y,gap("top")+height));
      // Store relative coordinates so rotation keeps the chosen corner.
      position.current={x:(x-gap("left"))/(width||1),y:(y-gap("top"))/(height||1)};
    }
    dock.style.left=x+"px";
    dock.style.top=y+"px";
    dock.style.right=dock.style.bottom="auto";
  }
  useLayoutEffect(()=>{
    const dock=handle.current?.closest<HTMLElement>(".music-dock");
    if(!dock)return;
    function adjust(){if(position.current)place(position.current.x,position.current.y,true)}
    adjust();
    window.addEventListener("resize",adjust);
    const observer=typeof ResizeObserver==="function"?new ResizeObserver(adjust):null;
    observer?.observe(dock);
    return ()=>{
      observer?.disconnect();
      window.removeEventListener("resize",adjust);
      for(const side of ["left","top","right","bottom"])dock.style.removeProperty(side);
    };
  },[]);
  function end(e:PointerEvent){if(drag.current?.id===e.pointerId)drag.current=null}
  return {
    ref:handle,
    onPointerDown(e:PointerEvent<HTMLButtonElement>){
      if(!e.isPrimary||e.button!==0)return;
      const rect=e.currentTarget.closest(".music-dock")!.getBoundingClientRect();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={id:e.pointerId,dx:e.clientX-rect.left,dy:e.clientY-rect.top};
    },
    onPointerMove(e:PointerEvent<HTMLButtonElement>){
      const d=drag.current;
      if(d?.id===e.pointerId)place(e.clientX-d.dx,e.clientY-d.dy);
    },
    onPointerUp:end,onPointerCancel:end,onLostPointerCapture:end,
    onKeyDown(e:import("react").KeyboardEvent<HTMLButtonElement>){
      const delta:Record<string,number[]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      if(!delta[e.key])return;
      e.preventDefault();e.stopPropagation();
      const rect=e.currentTarget.closest(".music-dock")!.getBoundingClientRect();
      const [dx,dy]=delta[e.key];
      place(rect.left+dx*32,rect.top+dy*32);
    }
  };
}
