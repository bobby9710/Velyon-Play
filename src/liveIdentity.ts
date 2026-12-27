// Only strip technical quality suffixes. A regional suffix can identify a different feed.
export function liveIdentity(epgId?:string) {
 return epgId?.trim().toLowerCase().replace(/@(?:sd|hd|fhd|uhd|4k|[0-9]{3,4}p)$/i,"") || undefined;
}
