import "./abortSignals";
import { confirmAndroidUpdate } from "./androidUpdates";
import { Capacitor } from "@capacitor/core";
import { StrictMode, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { accountPreview } from "./account";
import { consumeProfileSwitch } from "./profiles";
import AccountGate from "./AccountGate";
import Velyon from "./Velyon";
import RecoveryBoundary from "./RecoveryBoundary";
import "./styles.css";
import "./motion.css";

const switchingProfile = consumeProfileSwitch();

function Opening() {
  useEffect(() => { void confirmAndroidUpdate(); }, []);
  const [visible, setVisible] = useState(() =>
    !switchingProfile && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  if (!visible) return null;
  return <div className="velyon-intro" aria-hidden="true" onAnimationEnd={event => {
    if (event.target === event.currentTarget) setVisible(false);
  }}>
    <img src={import.meta.env.BASE_URL + "favicon.svg"} width="112" height="112" alt=""/>
    <span>Velyon <b>Play</b></span>
  </div>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><RecoveryBoundary><Opening/>{accountPreview ? <AccountGate/> : <Velyon/>}</RecoveryBoundary></StrictMode>,
);

if (!Capacitor.isNativePlatform() && import.meta.env.PROD && /^https?:$/.test(location.protocol) &&
    !location.hostname.endsWith(".localhost") && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const worker = new URL(import.meta.env.BASE_URL + "sw.js", document.baseURI);
    void navigator.serviceWorker.register(worker).catch(console.warn);
  });
}
