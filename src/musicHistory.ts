import {isMusic} from "./homeShelves";
import {updateMusic} from "./music/library";
import type {Item} from "./catalog";
export function countMusic(item:Item) {
  if(isMusic(item) && item.youtubeId)updateMusic(item,"play");
}
