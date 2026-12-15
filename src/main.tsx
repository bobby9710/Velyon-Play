import { Capacitor } from "@capacitor/core";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { accountPreview } from "./account";
import AccountGate from "./AccountGate";
import Velyon from "./Velyon";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>{accountPreview ? <AccountGate/> : <Velyon/>}</StrictMode>,
);

if (!Capacitor.isNativePlatform() && import.meta.env.PROD && /^https?:$/.test(location.protocol) &&
    !location.hostname.endsWith(".localhost") && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const worker = new URL(import.meta.env.BASE_URL + "sw.js", document.baseURI);
    void navigator.serviceWorker.register(worker).catch(console.warn);
  });
}
