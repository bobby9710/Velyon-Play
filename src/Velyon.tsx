import { confirmAndroidUpdate } from "./androidUpdates";
import { useEffect, useState } from "react";
import App from "./App";
import ProfileChooser from "./ProfileChooser";
import { activeProfile, rememberProfileChoice, shouldChooseProfile, switchProfile } from "./profiles";

type Screen = "catalog" | "choose" | "manage";

export default function Velyon() {
  const [screen, setScreen] = useState<Screen>(() => shouldChooseProfile() ? "choose" : "catalog");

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
  return <ProfileChooser initiallyManaging={screen === "manage"} onResume={resume}
    onSelect={id => id === activeProfile().id ? resume() : switchProfile(id)}/>;
}
