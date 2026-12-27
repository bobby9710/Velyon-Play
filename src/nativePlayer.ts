import type { EpisodeCues } from "./episodeCues";
import { profileKey } from "./profiles";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { sourceFailed, sourceWorked } from "./sources";

type EpisodeOptions = EpisodeCues & {episodeMode?:boolean;autoAdvance?:boolean;nextTitle?:string};
type NativeResult = "unavailable" | "failed" | "completed" | "closed" | "previous" | "next";
const player = registerPlugin<{
  play(options: { url: string; urls: string[]; title: string; position: number; live: boolean; canPrevious: boolean; canNext: boolean; episodeMode?:boolean; autoAdvance?:boolean; introStart?:number; introEnd?:number; creditsStart?:number; nextTitle?:string }): Promise<{
    position: number; failed: boolean; completed?: boolean; channelDelta?: number; episodeDelta?: number; workedUrl?: string;
  }>;
  setLiveRemoteMode(options: { enabled: boolean }): Promise<void>;
  setExperienceMode(options: { mode: "music"|"games"|"none" }): Promise<void>;
  setVideoDisplayMode(options: { enabled: boolean }): Promise<void>;
  setLiveDisplayMode(options: { enabled: boolean }): Promise<void>;
  setShortsGestureRegion(options: { enabled: boolean; left?:number; top?:number; right?:number; bottom?:number }): Promise<void>;
  setShortsVolumeSync(options: { enabled: boolean }): Promise<void>;
  setShortsFullscreen(options: { enabled: boolean; kidsEdgeToEdge?: boolean }): Promise<void>;
}>("VelyonPlayer");

export async function setLiveRemoteMode(enabled: boolean) {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("VelyonPlayer")) return;
  try { await player.setLiveRemoteMode({ enabled }); } catch { /* Older APKs do not expose this bridge method. */ }
}

export async function setVideoDisplayMode(enabled: boolean) {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("VelyonPlayer")) return;
  try { await player.setVideoDisplayMode({ enabled }); } catch { /* Older APKs do not expose this bridge method. */ }
}

/** New bridge keeps auto-rotation enabled; older APKs retain their default orientation. */
export async function setLiveDisplayMode(enabled: boolean) {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("VelyonPlayer")) return;
  try { await player.setLiveDisplayMode({ enabled }); } catch { /* Legacy APK: keep immersive landscape until the new sensor-aware bridge is installed. */ await setVideoDisplayMode(enabled); }
}

export async function nativePlay(id: string, title: string, urls: string[], live = false, canPrevious = false, canNext = false, episode:EpisodeOptions = {}): Promise<NativeResult> {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("VelyonPlayer") || !urls.length) {
    return "unavailable";
  }
  const key = profileKey("velyon-progress-" + id);
  let position = 0;
  try { position = Math.max(0, Number(localStorage.getItem(key)) || 0) * 1000; } catch {}
  try {
    const result = await player.play({ url: urls[0], urls, title, position: live ? 0 : Math.round(position), live, canPrevious: !live && canPrevious, canNext: !live && canNext, episodeMode: !live&&!!episode.episodeMode,autoAdvance:!!episode.autoAdvance, introStart:Math.round((episode.intro?.start??-1)*1000),introEnd:Math.round((episode.intro?.end??-1)*1000),creditsStart:Math.round((episode.creditsStart??-1)*1000),nextTitle:episode.nextTitle });
    try {
      if (live || result.completed) localStorage.removeItem(key);
      else if (!result.failed || result.position > 0) localStorage.setItem(key, String(result.position / 1000));
    } catch {}
    if (result.failed) {
      for (const url of urls) sourceFailed(id, "android", url);
      return "failed";
    }
    if (result.workedUrl && urls.includes(result.workedUrl)) sourceWorked(id, "android", result.workedUrl,live);
    if (result.channelDelta === 1) return "next";
    if (result.channelDelta === -1) return "previous";
    if (result.episodeDelta === 1) return "next";
    if (result.episodeDelta === -1) return "previous";
    return result.completed ? "completed" : "closed";
  } catch { return "failed"; }
}

/** Only native Android can observe vertical gestures initiated inside a cross-origin iframe. */
export async function setShortsGestureRegion(rect?:DOMRect) {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("VelyonPlayer")) return false;
  try {
    await player.setShortsGestureRegion(rect?{enabled:true,left:rect.left/innerWidth,top:rect.top/innerHeight,right:rect.right/innerWidth,bottom:rect.bottom/innerHeight}:{enabled:false});
    return true;
  } catch { return false; }
}

export async function setShortsFullscreen(enabled:boolean,kidsEdgeToEdge=false) {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("VelyonPlayer")) return false;
  try { await player.setShortsFullscreen({enabled,kidsEdgeToEdge:enabled&&kidsEdgeToEdge}); return true; } catch { return false; }
}

/** Observe Android media-volume changes only while the adult Shorts feed is active. */
export async function setShortsVolumeSync(enabled:boolean) {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("VelyonPlayer")) return false;
  try { await player.setShortsVolumeSync({enabled}); return true; } catch { return false; }
}

/** Dedicated safe bridge for music sensor rotation and immersive games. */
export async function setExperienceMode(mode:"music"|"games"|"none") {
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("VelyonPlayer")) return false;
  try { await player.setExperienceMode({mode}); return true; } catch { return false; }
}
