import {profileKey} from "./profiles";
import type {Item} from "./catalog";
type Entry = {item:Item; plays:number; time:number};
const key=()=>profileKey("velyon-music-plays");
export function recentMusic():Entry[] {
  try {
    const rows:Entry[]=JSON.parse(localStorage.getItem(key()) || "[]");
    return rows.filter(r=>r.time>Date.now()-28*86400000 && /^[\w-]{11}$/.test(r.item.youtubeId||""));
  } catch {return [];}
}
export function countMusic(item:Item) {
  if(!item.id.startsWith("music-") || !item.youtubeId)return;
  const rows=recentMusic();
  const plays=(rows.find(r=>r.item.id===item.id)?.plays||0)+1;
  try {
    localStorage.setItem(key(),JSON.stringify([{item,plays,time:Date.now()},...rows.filter(r=>r.item.id!==item.id)].slice(0,60)));
    window.dispatchEvent(new Event("music-plays"));
  } catch {}
}
