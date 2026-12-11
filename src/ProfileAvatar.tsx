import { Clapperboard, Compass, Headphones, Moon, Sparkles, Zap } from "lucide-react";
import { useState } from "react";
import type { Item } from "./catalog";
import type { Profile } from "./profiles";

const symbols = { violeta: Clapperboard, oceano: Compass, menta: Sparkles, coral: Zap, solar: Headphones, rosa: Moon };

export default function ProfileAvatar({ profile, artwork }: { profile: Pick<Profile, "name" | "avatar" | "kids">; artwork?: Item }) {
  const [failed, setFailed] = useState<string>();
  const symbol = typeof profile.avatar === "string" ? profile.avatar : undefined;
  const image = artwork?.image !== failed ? artwork?.image : undefined;
  const color = symbol ?? (profile.kids ? "menta" : "violeta");
  const Symbol = profile.kids ? Sparkles : symbol && symbols[symbol];
  return <span className="profile-avatar" data-color={color} aria-hidden="true">
    {image ? <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(image)}/>
      : Symbol ? <Symbol/> : Array.from(profile.name.trim())[0]?.toLocaleUpperCase("pt-BR") || "V"}
  </span>;
}
