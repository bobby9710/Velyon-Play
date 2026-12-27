import {catalogArtworkSources} from "./posterArtwork";
import type { Item } from "./catalog";

type Artwork = { src: string; width: number; height: number };
type CuratedArtwork = { desktop: Artwork; mobile?: Artwork; ultra?: Artwork; position?: string };
const image = (src: string, width: number, height: number): Artwork => ({ src, width, height });

// Keep this art separate from the catalog covers used in cards and details.
const featuredArtwork: Record<string, CuratedArtwork> = {
  "69wDIzrJ3wo": {
    desktop: image("https://is1-ssl.mzstatic.com/image/thumb/JE1yspqGxI4fKigFwag6Mw/1920x1080.jpg", 1920, 1080),
    mobile: image("https://is1-ssl.mzstatic.com/image/thumb/JE1yspqGxI4fKigFwag6Mw/1200x675.jpg", 1200, 675),
  },
  "zj3f0uvaLEU": {
    desktop: image("https://m.media-amazon.com/images/S/pv-target-images/bc778c4555fad7375cc5e5afdb892cfed932fafd20c233ded66b64b943203d47.png", 1920, 1080),
    mobile: image("https://m.media-amazon.com/images/S/pv-target-images/bc778c4555fad7375cc5e5afdb892cfed932fafd20c233ded66b64b943203d47._SX1080_FMpng_.png", 1080, 607),
    position: "79% 39%",
  },
  "Cwap2Qkja3o": {
    desktop: image("https://i.ytimg.com/vi/Cwap2Qkja3o/maxresdefault.jpg", 1280, 720),
  },
  "kPUPBc9ZTx0": {
    desktop: image("https://is1-ssl.mzstatic.com/image/thumb/JyX-Ti5zOJvbxMusWbXtvA/1920x1080.jpg", 1920, 1080),
    mobile: image("https://is1-ssl.mzstatic.com/image/thumb/JyX-Ti5zOJvbxMusWbXtvA/1200x675.jpg", 1200, 675),
  },
  "Jsb3g5QL8xY": {
    desktop: image("https://images.hdqwalls.com/download/kin-movie-5k-ja-3000x2000.jpg", 3000, 2000),
    ultra: image("https://www.10wallpaper.com/wallpaper/3840x2160/1809/Kin_2018_HD_Movie_Poster_3840x2160.jpg", 3840, 2160),
  },
  "Qgsq_z5NvxQ": {
    desktop: image("https://image.tmdb.org/t/p/original/22k2g1Rd5qba9nSSNmFeUneepTx.jpg", 3840, 2160),
    mobile: image("https://image.tmdb.org/t/p/w780/22k2g1Rd5qba9nSSNmFeUneepTx.jpg", 780, 438),
  },
  "7YEBYYApGBg": {
    desktop: image("https://every.film/api/v1/img/media/e36794a8-acea-4690-a10d-054bc5873d2b/80117d155cad9274.jpg", 1920, 1080),
  },
  "AZpRRUgvqKM": {
    desktop: image("https://www.syfy.com/sites/syfy/files/styles/scale_1280/public/media_mpx/thumbnails/tve-static-syfy.akamaized.net/prod/image/7/139/lavalantula_tile_1600x900_800x450_519715395980.jpg", 1280, 720),
  },
};

export function spotlightArtwork(item: Item, mobile: boolean, screenPixels: number) {
  const video = item.youtubeId && /^[\w-]{11}$/.test(item.youtubeId) ? item.youtubeId : undefined;
  const art = video ? featuredArtwork[video] : undefined;
  const candidates: Artwork[] = [];
  if (art) {
    if (mobile && art.mobile) candidates.push(art.mobile);
    else if (screenPixels >= 3000 && art.ultra) candidates.push(art.ultra);
    candidates.push(art.desktop);
  }
  if (video) candidates.push(image("https://i.ytimg.com/vi/" + video + "/maxresdefault.jpg", 960, 540));
  for(const src of catalogArtworkSources(item,"").filter(Boolean))candidates.push(image(src,0,0));
  return {
    candidates: candidates.filter((candidate, index) => candidate.src &&
      candidates.findIndex(entry => entry.src === candidate.src) === index),
    position: art?.position,
  };
}
