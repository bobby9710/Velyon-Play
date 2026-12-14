type TVWindow=Window & {tizen?:{tvinputdevice?:{registerKey:(key:string)=>void}},webOS?:unknown,webapis?:unknown};
import { Capacitor } from "@capacitor/core";

const simulateTV = new URLSearchParams(location.search).get("tv") === "1";

export function tvPlatform(){const w=window as TVWindow;return w.tizen?"tizen":w.webOS||/webOS|Web0S/i.test(navigator.userAgent)?"webos":Capacitor.getPlatform()==="android"&&(/\bAFT[A-Z0-9]+\b|Android TV|Google TV/i.test(navigator.userAgent))?"android":simulateTV?"browser":null}
export function initTV(){if(!tvPlatform())return;document.documentElement.classList.add("smart-tv");const w=window as TVWindow;for(const key of ["ChannelUp","ChannelDown","MediaPlay","MediaPause","MediaPlayPause","MediaStop","MediaRewind","MediaFastForward"]){try{w.tizen?.tvinputdevice?.registerKey(key)}catch{}}}
export function remoteKey(e:KeyboardEvent){if(Capacitor.getPlatform()==="android"){const arrows:Record<number,string>={19:"ArrowUp",20:"ArrowDown",21:"ArrowLeft",22:"ArrowRight"};if(arrows[e.keyCode])return arrows[e.keyCode]}return ({427:"ChannelUp",428:"ChannelDown",10009:"GoBack",461:"GoBack",415:"MediaPlay",19:"MediaPause",10252:"MediaPlayPause",413:"MediaStop",412:"MediaRewind",417:"MediaFastForward"} as Record<number,string>)[e.keyCode]||e.key}
