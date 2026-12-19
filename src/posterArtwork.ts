// Portrait artwork for the home rails only. A custom catalog image always takes priority.
const portraits: Record<string, string> = {
  "69wDIzrJ3wo": "MV5BNjg3OTkwNjQxN15BMl5BanBnXkFtZTcwMDY1MTMzNg@@", // Love's Kitchen (2011)
  "zj3f0uvaLEU": "MV5BMWY4ZGM5ODItOWRjMC00OGQyLWJiNzMtNjBmMTA4NjY0MDU3XkEyXkFqcGc@", // Totally Spies! The Movie (2009)
  "Cwap2Qkja3o": "MV5BMTg1Mzc5Mjg0OV5BMl5BanBnXkFtZTcwMjk3NTk5NA@@", // Elle: A Modern Cinderella Tale (2010)
  "kPUPBc9ZTx0": "MV5BZjA0NDJhMTctYzM5NS00YTM0LTk5YjMtMzUyMzM2OGE1ZDhmXkEyXkFqcGc@", // Into the Sun (1991)
  "Jsb3g5QL8xY": "MV5BOWQ2OTRhZWYtODY5ZC00NDI0LWIxN2MtMDk2YWI3Zjg1Y2NhXkEyXkFqcGc@", // Kin (2018)
  "Qgsq_z5NvxQ": "MV5BMjE1NTkyNjA1MV5BMl5BanBnXkFtZTgwNTUzMzA2MDE@", // Cool Dog (2010)
  "7YEBYYApGBg": "MV5BMjEzNTIwMjg2OV5BMl5BanBnXkFtZTcwMzMxNzg0MQ@@", // The Contract (2006)
  "AZpRRUgvqKM": "MV5BMjEzMTY5OTEzNV5BMl5BanBnXkFtZTgwNzgwODM2NTE@", // Lavalantula (2015)
  "aeF2u_QCy6A": "MV5BMTg3MjE2MjI4OF5BMl5BanBnXkFtZTcwMDU5MTk5MQ@@", // Bone Eater (2007)
  "wBAqZwNiIBM": "MV5BNzJkYjA4YjEtMTZlZi00NjFjLTgwNDMtN2VhYTY0MDU3ZjcwXkEyXkFqcGc@", // Lucky Number Slevin (2006)
  "VDFrQNZaqdI": "MV5BMmY5YTkxYTYtODljMy00NGNhLWFhNjgtNjkzZjE0MjI0YjkyXkEyXkFqcGc@", // Mayberry Man (2021)
  "Qgvdo-_6cwo": "MV5BMTg0NTU2OTE2OF5BMl5BanBnXkFtZTcwMDQ0NjQ2MQ@@", // The Tournament (2009)
  "bUzNgEynP-8": "MV5BZTRhNGFlMWUtOTZiMy00NzZiLTk4NDQtY2E1NzRlZDFkNzY1XkEyXkFqcGc@", // The Arrival (1996)
  "YA5QMURsKdU": "MV5BNGI0NWQ2YTUtZjljMC00MzI0LTg0NmQtY2I2YjliNmYyYTkwXkEyXkFqcGc@", // Lucy Shimmers and the Prince of Peace (2020)
  "bjbXTx23kgY": "MV5BZmRhMTg5MmMtYmQxNy00Y2MxLTlhZDYtMDcwMDA3ODg2ODhmXkEyXkFqcGc@", // The House Elf (2019)
  "hM58GiQecRQ": "MV5BMjM5Mzg5NjA0Nl5BMl5BanBnXkFtZTcwMjg3MDEyMw@@", // Furry Vengeance (2010)
  "tres-espias-demais": "MV5BNzRlMzNjNGMtOTNkYy00NTI3LWI4M2UtZTgxNDA4OTg3MWFkXkEyXkFqcGc@", // Totally Spies! (2001)
  "winx-club": "MV5BOWFkZDEzMWQtYTg1ZS00NTE3LWFiY2MtZjY2YTdhM2NmOTcxXkEyXkFqcGc@", // Winx Club (2004)
  "beyblade-burst": "MV5BN2M3MjI5MTItYTM5ZC00ZmVkLWJmYzgtYWMwNGU2YmFjMmU3XkEyXkFqcGc@", // Beyblade Burst (2016)
  "beyblade-metal-fusion": "MV5BNzE3OTE2ZTQtYzVmYi00MWIzLTg2NDUtNDk3MGRlYjEwNDg3XkEyXkFqcGc@", // Beyblade: Metal Fusion (2009)
  "beyblade-x": "MV5BMmM0OGU2NjgtYmE5ZS00MGU3LWFkYmQtODZkMThhMDA4ZTdmXkEyXkFqcGc@", // Beyblade X (2023)
  "pokemon-liga-indigo": "MV5BMzE0ZDU1MzQtNTNlYS00YjNlLWE2ODktZmFmNDYzMTBlZTBmXkEyXkFqcGc@", // Pokémon (1997)
  "yu-gi-oh-gx": "MV5BNzc1Y2JhY2EtMWZjZS00MmNhLWFlYTktMGM5NGYwNmIyYmUzXkEyXkFqcGc@", // Yu-Gi-Oh! GX (2004)
  "yu-gi-oh-duel-monsters": "MV5BYTEwNzZmOGEtZGQ2MS00NzIxLWJkNGUtZTVlZjBmOTZlY2MzXkEyXkFqcGc@", // Yu-Gi-Oh! Duel Monsters (2000)
  "shared-series-5727e686-d50a-42a3-91d1-05688695785e": "MV5BZGY1MTQyMDctNWMzYS00NmI4LWI1ZDYtMTFlYmFhZmJmZmIzXkEyXkFqcGc@", // The Best Thing (2025)
  "shared-series-e1fa80d1-05ef-4924-943a-6bde465f786a": "MV5BMmRjYmJmN2QtMTNiMS00MGRkLTg0NWItMGMyNGE5ODE4ZjkyXkEyXkFqcGc@", // The Woody Woodpecker Show (1999)
  "ISgmlhSJopU": "MV5BMTI1ZDM3ZjktYTM0YS00MTBmLThiYzUtYjgyMzc2MjlkZGMwXkEyXkFqcGc@", // XIII: The Conspiracy (2008)
  "4NmfCDLP4oA": "MV5BMjM1ODUzMTU1NV5BMl5BanBnXkFtZTgwMzcwMzY1NDM@", // Braven (2018)
  "ZcImgFZmidg": "MV5BMTM5NjE2NzI2Ml5BMl5BanBnXkFtZTcwNDY0ODUyMw@@", // Harry Brown (2009)
  "ZyL5hct8qSg": "MV5BMTdjOTAzOTgtNWI1My00YzZkLWI2YWMtYjQ2MTAxOTI4YWQzXkEyXkFqcGc@", // The Gangster, the Cop, the Devil (2019)
  "Oumgi3t6AVg": "MV5BZjU5ZDc0MGMtNWM3NS00YzY0LWE2OTgtY2MwMDUzNTU3NzQ2XkEyXkFqcGc@", // Ip Man 4: The Finale (2019)
  "WOeb4CbR2f0": "MV5BMTVhNDYzYjEtMjcyOS00ZTI4LTg2YmQtZTg0YmFjMjU1Y2IzXkEyXkFqcGc@", // Master Z: The Ip Man Legacy (2018)
  "_rzqL_RpssM": "MV5BNmQ1MWZmOWUtYmFjYS00OWM3LTkxYzktYWE5MTEyMzUxODc2XkEyXkFqcGc@", // Force of Nature (2020)
  "nRIxJKHiZ6A": "MV5BMTY4OTIwODg4Ml5BMl5BanBnXkFtZTcwNjg0MDY1OA@@", // Broken City (2013)
  "xOcXdNdkk6Q": "MV5BZTgxYmU0MWYtZmRhNS00MzI1LWE4Y2UtYWEwMmUzNWQyZDM4XkEyXkFqcGc@", // Driven to Kill (2009)
  "D1gT-8nSubM": "MV5BZjI5MTgyM2MtZDlkYi00MGVkLTljNDMtNDQ3NmE5ZTRmNGY2XkEyXkFqcGc@", // The Invincible Dragon (2019)
  "BUMo0CS23T4": "MV5BNWMwN2QwNDgtMmI0ZC00NmVmLTlhYmYtNzVlNjRlNTNkN2I3XkEyXkFqcGc@", // Amazon Queen (2021)
  "vdFnpGNSegY": "MV5BMTgzMTU0N2UtNTE1Yi00NTAzLWI0NDctYzBiMzIyYjVhYmMxXkEyXkFqcGc@", // Danger on Party Island (2024)
};

export function posterSources(key: string, original: string, fallback: string) {
  if (!/^https:\/\/(?:i\d*\.ytimg\.com|img\.youtube\.com)\/vi(?:_webp)?\//i.test(original)) return original ? [original, fallback] : [fallback];
  const portrait = portraits[key];
  const wide = original.replace(/\/hqdefault\.jpg(?=\?|$)/, "/mqdefault.jpg");
  const poster = portrait ? "https://m.media-amazon.com/images/M/" + portrait + "._V1_QL82_UX480_.jpg" : wide;
  return [...new Set([poster, wide, original, fallback])];
}

// On Android a failed large cover must not hide an otherwise playable title.
// Only use variants of the same artwork or the item's own video thumbnail.
export function catalogArtworkSources(item:{image:string;youtubeId?:string;fallbackImage?:string},fallback:string) {
  const sources=[item.image];
  try{
    const url=new URL(item.image);
    if(url.hostname==="image.tmdb.org"&&url.pathname.startsWith("/t/p/original/"))
      sources.push(item.image.replace("/t/p/original/","/t/p/w500/"));
    if(url.hostname==="localhost"&&/^\/covers\/[a-z0-9-]+\.(jpg|png|webp)$/.test(url.pathname))
      sources.push("https://velyon-play.vercel.app"+url.pathname);
  }catch{}
  if(item.fallbackImage) sources.push(item.fallbackImage);
  if(item.youtubeId&&/^[\w-]{11}$/.test(item.youtubeId)){
    sources.push("https://i.ytimg.com/vi/"+item.youtubeId+"/hqdefault.jpg",
      "https://i.ytimg.com/vi/"+item.youtubeId+"/mqdefault.jpg");
  }
  return [...new Set([...sources.filter(Boolean),fallback])];
}

// Only use explicitly available sizes from known artwork providers; custom URLs remain untouched.
export function adaptiveArtwork(sources:string[],compact:boolean){
  if(!compact)return sources;
  return [...new Set(sources.flatMap(source=>{
    if(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:original|w780|w500)\//.test(source))
      return [source.replace(/\/t\/p\/(?:original|w780|w500)\//,"/t/p/w342/"),source];
    return [source];
  }))];
}
