import React from "react";import{createRoot}from"react-dom/client";import App from "./App";import "./styles.css";createRoot(document.getElementById("root")!).render(<React.StrictMode><App/></React.StrictMode>);
if (import.meta.env.PROD && /^https?:$/.test(location.protocol) &&
    !location.hostname.endsWith(".localhost") && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const worker = new URL(import.meta.env.BASE_URL + "sw.js", document.baseURI);
    void navigator.serviceWorker.register(worker).catch(console.warn);
  });
}
