import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { setLiveDisplayMode } from "./nativePlayer";
import { tvPlatform } from "./tvPlatform";

type SensorOrientation = ScreenOrientation & {
  lock?: (orientation: "any") => Promise<void>;
};

/** Keep one owner of the sensor/immersive mode for the entire video session.
 * Fullscreen and visibility events can arrive after the initial playback gesture.
 */
export function usePlaybackDisplay(active: boolean) {
  useEffect(() => {
    if (!active) return;
    if (Capacitor.getPlatform() === "android") {
      void setLiveDisplayMode(true);
      return () => { void setLiveDisplayMode(false); };
    }
    if (Capacitor.isNativePlatform() || tvPlatform() || !matchMedia("(pointer: coarse)").matches) return;

    const orientation = screen.orientation as SensorOrientation | undefined;
    if (!orientation) return;
    let disposed = false;
    let generation = 0;
    let owned = false;
    const release = () => {
      if (!owned) return;
      owned = false;
      try { orientation.unlock(); } catch {}
    };
    const sync = () => {
      const request = ++generation;
      if (document.visibilityState === "hidden" || !document.fullscreenElement) {
        release();
        return;
      }
      if (owned) return;
      // 'any' follows the sensor rather than pinning landscape or portrait.
      // Browser permissions / OS orientation restrictions may reject this.
      try {
        void orientation.lock?.("any").then(() => {
          if (disposed || request !== generation) {
            if (disposed || !document.fullscreenElement) {
              try { orientation.unlock(); } catch {}
            }
            return;
          }
          owned = true;
        }).catch(() => {});
      } catch {}
    };
    sync();
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      disposed = true;
      generation++;
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("visibilitychange", sync);
      release();
    };
  }, [active]);
}
