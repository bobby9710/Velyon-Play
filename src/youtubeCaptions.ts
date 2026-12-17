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
        player.unloadModule("captions");applied=true;
      }
    }catch{/* The external player can choose its own caption preference. */}
  };
}


// Shorts use a minimal player. Try both undocumented module names during
// startup, even when getOptions is unavailable or the module arrives late.
// Keep this bounded so API-change events cannot trigger a recursive loop
// or continuously override a viewer's later manual caption selection.
export function shortsCaptionsOff(now=Date.now){
  let start:number|undefined,last=-Infinity,attempts=0,running=false;
  return (player:CaptionPlayer)=>{
    if(running||attempts>=8||typeof player.unloadModule!=="function")return;
    const time=now();
    start??=time;
    if(time-start>4000||time-last<120)return;
    attempts++;last=time;running=true;
    try{
      for(const module of ["captions","cc"]){
        try{player.unloadModule(module)}catch{/* Not present in every SDK build. */}
      }
    }finally{running=false}
  };
}
