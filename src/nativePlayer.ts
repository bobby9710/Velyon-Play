import {Capacitor,registerPlugin} from "@capacitor/core";
const player=registerPlugin<{play(options:{url:string;title:string;position:number}):Promise<{position:number;failed:boolean}>}>("VelyonPlayer");
export async function nativePlay(id:string,title:string,url:string):Promise<boolean>{
 if(Capacitor.getPlatform()!=="android"||!Capacitor.isPluginAvailable("VelyonPlayer")||!url.startsWith("https://"))return false;
 const key="velyon-progress-"+id;let position=0;try{position=Math.max(0,Number(localStorage.getItem(key))||0)*1000}catch{}
 try{const result=await player.play({url,title,position:Math.round(position)});try{localStorage.setItem(key,String(result.position/1000))}catch{}return !result.failed}catch{return false}
}
