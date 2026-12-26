import {createDriveRange} from "./driveEpisodeRange";
import {identifySourceChapters} from "./localEpisodeChapters";
export async function scanDriveChapters(url:string,signal:AbortSignal){
 try{const source=createDriveRange(url,location.origin,signal,16*1024*1024);return await identifySourceChapters({size:await source.getSize(),read:source.read})}catch{return {}}
}
