import {Capacitor,registerPlugin} from "@capacitor/core";
const player=registerPlugin<{play(options:{url:string;title:string;position:number;live:boolean}):Promise<{position:number;failed:boolean;completed?:boolean;channelDelta?:number}>}>("VelyonPlayer");
export async function nativePlay(id:string,title:string,url:string,live=false):Promise<"unavailable"|"failed"|"completed"|"closed"|"previous"|"next">{
 if(Capacitor.getPlatform()!=="android"||!Capacitor.isPluginAvailable("VelyonPlayer")||!url.startsWith("https://"))return "unavailable";
 const key="velyon-progress-"+id;let position=0;try{position=Math.max(0,Number(localStorage.getItem(key))||0)*1000}catch{}
 try{const result=await player.play({url,title,position:live?0:Math.round(position),live});try{live||result.completed?localStorage.removeItem(key):localStorage.setItem(key,String(result.position/1000))}catch{}if(result.channelDelta===1)return "next";if(result.channelDelta===-1)return "previous";return result.failed?"failed":result.completed?"completed":"closed"}catch{return "failed"}
}
