import { Clapperboard, Compass, Headphones, Moon, Sparkles, Zap } from "lucide-react";
import type { Profile } from "./profiles";

const symbols = { violeta: Clapperboard, oceano: Compass, menta: Sparkles, coral: Zap, solar: Headphones, rosa: Moon };

export default function ProfileAvatar({ profile }: { profile: Pick<Profile, "name" | "avatar" | "kids"> }) {
  const color = profile.avatar ?? (profile.kids ? "menta" : "violeta");
  const Symbol = profile.kids ? Sparkles : profile.avatar && symbols[profile.avatar];
  return <span className="profile-avatar" data-color={color} aria-hidden="true">
    {Symbol ? <Symbol/> : Array.from(profile.name.trim())[0]?.toLocaleUpperCase("pt-BR") || "V"}
  </span>;
}
