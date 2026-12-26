// Remove filename/encoder decorations before episode parsing or external title lookup.
export function cleanCommunityName(input:string){
  let name=input.normalize("NFC").replace(/\.(?:mp4|webm|mkv|avi|mov|m3u8)$/i,"").trim();
  const downloaded=/^(?:(?:YTSave\.to|y2mate\.com|savefrom\.net|yt5s(?:\.com)?)[_ .-]+)(?:YouTube[_ .-]+Media[_ .-]+)?/i;
  const prefix=downloaded.exec(name);
  if(prefix){name=name.slice(prefix[0].length).replace(/^[A-Za-z0-9_-]{11}(?=[_ .])[_ .]+/,"")}
  name=name.replace(/(?:^|\s|[_ .-])(?:YouTube[_ .-]+Media)[_ .-]+[A-Za-z0-9_-]{11}(?=[_ .-])/gi," ");
  // Preserve SxxExx, episode coordinates, year and substantive punctuation until draft parsing.
  name=name.replace(/[._]+/g," ").replace(/(?<=\p{L})-(?=\p{L})/gu," ");
  name=name.replace(/\s*\(\d{1,3}\)\s*$/,"");
  name=name.replace(/\b(?:filme\s+completo|full\s+movie|filme\s+dublado|filme\s+legendado|watch\s+online|assistir\s+online)\b.*$/i,"");
  // A technical suffix after a year or episode is not part of the work title.
  name=name.replace(/(\b(?:19|20)\d{2}|\bS\d{1,3}E\d{1,4})\s+(?:WEB[- ]?DL|WEB[- ]?RIP|BLU[- ]?RAY|\d{3,4}p|x26[45]|h26[45])\b.*$/i,"$1");
  name=name.replace(/\b(?:\d{3,4}p|4k|8k|full\s*hd|ultra\s*hd|web[- ]?dl|web[- ]?rip|blu[- ]?ray|brrip|hdrip|hdtv|x26[45]|h26[45]|hevc|aac|dublado|dublada|legendado|legendada|dual\s+audio|pt[- ]?br)\b/gi," ");
  name=name.replace(/(?:\s+0\d{2,3}|\s+\(\d{1,3}\))\s*$/,"");
  return name.replace(/\[\s*\]|\(\s*\)/g,"").replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu,"").replace(/\s+/g," ").trim().slice(0,250);
}
export function titleKey(input:string){return input.normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR").replace(/[^\p{L}\p{N}]+/gu," ").trim()}
