import { restoreAccount } from "./account";
import { Capacitor } from "@capacitor/core";
import React from "react";import{createRoot}from"react-dom/client";import Velyon from "./Velyon";import "./styles.css";void restoreAccount().finally(() => {
  createRoot(document.getElementById("root")!).render(<React.StrictMode><Velyon/></React.StrictMode>);
});
if (!Capacitor.isNativePlatform() && import.meta.env.PROD && /^https?:$/.test(location.protocol) &&
    !location.hostname.endsWith(".localhost") && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const worker = new URL(import.meta.env.BASE_URL + "sw.js", document.baseURI);
    void navigator.serviceWorker.register(worker).catch(console.warn);
  });
}
