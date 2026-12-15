import { confirmAndroidUpdate } from "./androidUpdates";
import { useEffect, useState } from "react";
import App from "./App";
import { currentAccount } from "./account";
import ProfileAvatar from "./ProfileAvatar";
import ProfileChooser from "./ProfileChooser";
import { activeProfile, clearProfileArrival, pendingProfileArrival, needsMainProfileSetup, rememberProfileChoice, shouldChooseProfile, switchProfile } from "./profiles";

type Screen = "catalog" | "choose" | "manage" | "setup" | "entry";

export default function Velyon() {
  const [screen, setScreen] = useState<Screen>(() => {
    if (needsMainProfileSetup()) return "setup";
    if (shouldChooseProfile()) return currentAccount() ? "entry" : "choose";
    return "catalog";
  });

  const [leaving, setLeaving] = useState(false);
  const [arriving, setArriving] = useState(pendingProfileArrival);
  useEffect(() => {
    clearProfileArrival();
    void confirmAndroidUpdate();
  }, []);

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

  if (screen === "catalog") return <>
    <App onProfiles={manage => {
      setArriving(false);
      setLeaving(true);
      setScreen(manage ? "manage" : "choose");
    }}/>
    {arriving && !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      <div className="profile-arrival" aria-hidden="true" onAnimationEnd={event => {
        if (event.target === event.currentTarget) setArriving(false);
      }}>
        <ProfileAvatar profile={activeProfile()}/>
        <strong>{activeProfile().name}</strong>
      </div>}
  </>;
  return <>
    {leaving && !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      <div className="profile-departure" aria-hidden="true" onAnimationEnd={event => {
        if (event.target === event.currentTarget) setLeaving(false);
      }}>
        <ProfileAvatar profile={activeProfile()}/>
        <strong>{activeProfile().name}</strong>
      </div>}
    <ProfileChooser initiallyManaging={screen === "manage"}
    setup={screen === "setup"} onSetupComplete={() => setScreen("entry")}
    onResume={screen === "entry" || screen === "setup" ? undefined : resume}
    onSelect={id => {
      if (id !== activeProfile().id) return switchProfile(id);
      setArriving(true);
      resume();
    }}/></>;
}
