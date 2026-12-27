import { Capacitor, registerPlugin } from "@capacitor/core";

type UpdateStatus = {
  available: boolean;
  version?: string;
  revision?: string;
  needsApk?: boolean;
};

const updater = registerPlugin<{
  check(): Promise<UpdateStatus>;
  install(options: { revision: string }): Promise<void>;
  confirmReady(options: { revision: string }): Promise<void>;
}>("VelyonUpdates");

export function supportsAndroidUpdates() {
  return Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("VelyonUpdates");
}

export const checkAndroidUpdate = () => updater.check();
export const installAndroidUpdate = (revision: string) => updater.install({ revision });

export async function confirmAndroidUpdate() {
  if (!supportsAndroidUpdates()) return;
  try {
    const response = await fetch(new URL(import.meta.env.BASE_URL + "android-update.json", document.baseURI), { cache: "no-store" });
    if (!response.ok) return;
    const { revision } = await response.json();
    if (typeof revision === "string" && /^[a-f0-9]{64}$/.test(revision)) {
      await updater.confirmReady({ revision });
    }
  } catch {}
}
