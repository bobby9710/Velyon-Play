import { useState } from "react";
import type { Item } from "./catalog";
import {useNativeThumbnail} from "./useNativeThumbnail";
import { spotlightArtwork } from "./spotlightArtwork";

export default function SpotlightArt({ item }: { item: Item }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [{ candidates, position }] = useState(() => spotlightArtwork(item,
    window.matchMedia("(max-width: 600px) and (max-resolution: 2dppx)").matches,
    window.innerWidth * (window.devicePixelRatio || 1)));
  const source = candidates[attempt];
  const {src,tryDirect}=useNativeThumbnail(source?.src);

  function next() {
    setLoaded(false);
    if (!tryDirect()) setAttempt(attempt + 1);
  }

  return <div className="hero-art" aria-hidden="true">
    {source && src && <img key={src} src={src} alt="" decoding="async" fetchPriority="high"
      style={{ visibility: loaded ? "visible" : "hidden", objectPosition: source.width ? position : undefined }}
      onError={next} onLoad={event => {
        const { naturalWidth, naturalHeight } = event.currentTarget;
        // A missing YouTube thumbnail can return a valid, 120×90 placeholder.
        if (naturalWidth < source.width || naturalHeight < source.height ||
            (source.width > 0 && naturalWidth / naturalHeight < 1.4)) next();
        else setLoaded(true);
      }}/>}
  </div>;
}
