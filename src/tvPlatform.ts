type TVWindow=Window & {tizen?:{tvinputdevice?:{registerKey:(key:string)=>void}},webOS?:unknown,webapis?:unknown};
export function tvPlatform(){const w=window as TVWindow;return w.tizen?"tizen":w.webOS||/webOS|Web0S/i.test(navigator.userAgent)?"webos":null}
export function initTV(){if(!tvPlatform())return;document.documentElement.classList.add("smart-tv");const w=window as TVWindow;for(const key of ["MediaPlay","MediaPause","MediaPlayPause","MediaStop","MediaRewind","MediaFastForward"]){try{w.tizen?.tvinputdevice?.registerKey(key)}catch{}}}
export function remoteKey(e:KeyboardEvent){return ({10009:"GoBack",461:"GoBack",415:"MediaPlay",19:"MediaPause",10252:"MediaPlayPause",413:"MediaStop",412:"MediaRewind",417:"MediaFastForward"} as Record<number,string>)[e.keyCode]||e.key}
