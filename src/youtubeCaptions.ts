// The documented embed parameters defer to the viewer's YouTube preference.
// Some player versions expose unloadModule; turn off the captions module once
// during startup when available, never repeatedly override manual selection.
export type CaptionPlayer={getOptions?:()=>string[];unloadModule?:(module:string)=>void};
export function defaultCaptionsOff(){
  let applied=false;
  const started=Date.now();
  return (player:CaptionPlayer)=>{
    if(applied||Date.now()-started>10000)return;
    try{
      if(player.unloadModule&&player.getOptions?.().includes("captions")){
        applied=true;player.unloadModule("captions");
      }
    }catch{/* The external player can choose its own caption preference. */}
  };
}
