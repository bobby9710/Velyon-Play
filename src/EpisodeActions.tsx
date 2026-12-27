import { useState } from "react";
import type { Item } from "./catalog";
import { introTarget, creditsReached, showManualNext } from "./episodeCues";
import NextEpisodePrompt from "./NextEpisodePrompt";

export default function EpisodeActions({item,position,duration,ended,paused,autoAdvance,nextTitle,onNext,onSeek}:{
  item:Item;position:number;duration:number;ended:boolean;paused:boolean;autoAdvance:boolean;
  nextTitle?:string;onNext?:()=>void;onSeek:(time:number)=>void;
}){
  const [cancelled,setCancelled]=useState(false);
  const eligible=!!item.seriesId && item.kind!=="Canal";
  const target=eligible?introTarget(item,position,duration):undefined;
  const atCredits=eligible&&creditsReached(item,position,duration);
  // Cancelling is respected for the rest of this episode, including its end.
  const manualFallback=eligible&&showManualNext(position,duration)&&target===undefined;
  const showNext=!!onNext&&!cancelled&&(ended||atCredits||manualFallback);
  return <>
    {target!==undefined&&!ended&&<button data-focusable className="primary skip-intro" onClick={()=>onSeek(target)}>Pular abertura</button>}
    {showNext&&<NextEpisodePrompt title={nextTitle||"Próximo episódio"} autoAdvance={autoAdvance&&(ended||atCredits)}
      running={ended||!paused} onNext={onNext!} onCancel={()=>setCancelled(true)}/>}
  </>;
}
