import { Clapperboard, Compass, Headphones, Moon, Sparkles, Zap } from "lucide-react";
import { useState } from "react";
import { characterFor } from "./profileCharacters";
import type { Profile } from "./profiles";

const symbols = { violeta: Clapperboard, oceano: Compass, menta: Sparkles, coral: Zap, solar: Headphones, rosa: Moon };

export default function ProfileAvatar({ profile }: { profile: Pick<Profile, "name" | "avatar" | "kids"> }) {
  const [failed, setFailed] = useState<string>();
  const symbol = typeof profile.avatar === "string" ? profile.avatar : undefined;
  const character = typeof profile.avatar === "object" && characterFor(profile.avatar.characterId, profile.kids);
  const color = symbol ?? (profile.kids ? "menta" : "violeta");
  const Symbol = symbol ? symbols[symbol] : profile.kids ? Sparkles : undefined;
  return <span className="profile-avatar" data-color={color} data-character={character ? character.id : undefined} aria-hidden="true">
    {character && character.glyph ? <span className="avatar-original" style={{background:"linear-gradient(145deg,"+character.palette+")"}}>{character.glyph}</span> : character && character.portrait && failed !== character.portrait ? <img className="avatar-portrait" src={character.portrait} alt=""
      loading="lazy" referrerPolicy="no-referrer" style={{ objectPosition: character.position }}
      onError={() => setFailed(character.portrait)}/>
      : Symbol ? <Symbol/> : Array.from(profile.name.trim())[0]?.toLocaleUpperCase("pt-BR") || "V"}
  </span>;
}
