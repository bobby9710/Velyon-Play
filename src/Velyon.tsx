import { confirmAndroidUpdate } from "./androidUpdates";
import { useEffect, useState } from "react";
import App from "./App";
import { currentAccount } from "./account";
import ProfileChooser from "./ProfileChooser";
import { activeProfile, needsMainProfileSetup, rememberProfileChoice, shouldChooseProfile, switchProfile } from "./profiles";

type Screen = "catalog" | "choose" | "manage" | "setup" | "entry";

export default function Velyon() {
  const [screen, setScreen] = useState<Screen>(() => {
    if (needsMainProfileSetup()) return "setup";
    if (shouldChooseProfile()) return currentAccount() ? "entry" : "choose";
    return "catalog";
  });

  useEffect(() => { void confirmAndroidUpdate(); }, []);

  useEffect(() => {
    if (screen === "catalog") return;
    const sync = () => { if (activeProfile().kids === true) setScreen("catalog"); };
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, [screen]);

  function resume() {
    rememberProfileChoice();
    setScreen("catalog");
  }

  if (screen === "catalog") return <App onProfiles={manage => setScreen(manage ? "manage" : "choose")}/>;
  return <ProfileChooser initiallyManaging={screen === "manage"}
    setup={screen === "setup"} onSetupComplete={() => setScreen("entry")}
    onResume={screen === "entry" || screen === "setup" ? undefined : resume}
    onSelect={id => id === activeProfile().id ? resume() : switchProfile(id)}/>;
}
