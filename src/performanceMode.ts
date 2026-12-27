// Conservative defaults when browsers omit hardware capability hints.
export function constrainedDevice() {
  if(typeof navigator==="undefined")return false;
  const memory=(navigator as Navigator & {deviceMemory?:number}).deviceMemory;
  const data=(navigator as Navigator & {connection?:{saveData?:boolean}}).connection;
  return !!data?.saveData || (memory!==undefined&&memory<=4) ||
    /Android|AFT[A-Z0-9]+|Tizen|webOS|Web0S/i.test(navigator.userAgent) ||
    (typeof location!=="undefined"&&new URLSearchParams(location.search).get("tv")==="1");
}
