import {useState,type ImgHTMLAttributes} from "react";
import type {Item} from "./catalog";
import {useNativeThumbnail} from "./useNativeThumbnail";
import {useArtworkVisibility} from "./useArtworkVisibility";
import {constrainedDevice} from "./performanceMode";
import {adaptiveArtwork,catalogArtworkSources} from "./posterArtwork";

type Props=Omit<ImgHTMLAttributes<HTMLImageElement>,"src"|"onError"> & {item:Item; fallback?:string};
// A changed catalog item starts again at its chosen cover, rather than keeping an old fallback.
export default function CatalogArtwork({item,...props}:Props){
  return <Artwork key={item.id+":"+item.image+":"+item.youtubeId} item={item} {...props}/>;
}
function Artwork({item,fallback=import.meta.env.BASE_URL+"favicon.svg",...props}:Props){
  const sources=adaptiveArtwork(catalogArtworkSources(item,fallback),props.loading==="lazy"&&constrainedDevice());
  const [index,setIndex]=useState(0);
  const candidate=sources[index]??fallback;
  const {ref,visible}=useArtworkVisibility(props.loading!=="lazy");
  const {src,tryDirect}=useNativeThumbnail(visible?candidate:undefined);
  const next=()=>{if(!tryDirect())setIndex(i=>Math.min(i+1,sources.length-1))};
  return <img {...props} ref={ref} src={src} decoding={props.decoding??"async"} onError={next} onLoad={event=>{
    const image=event.currentTarget;
    if(image.naturalWidth===120&&image.naturalHeight===90&&/ytimg\.com|img\.youtube\.com/.test(candidate))next();
    else props.onLoad?.(event);
  }}/>;
}
