import { Check } from "lucide-react";
import { useState } from "react";
import type { Item } from "./catalog";
import { avatarCategories, catalogArtwork, resolveAvatarArtwork, type AvatarCategory } from "./catalogAvatars";
import ProfileAvatar from "./ProfileAvatar";
import { avatarOptions, type Profile, type ProfileAvatar as Avatar } from "./profiles";
import { catalogTitle } from "./vodCatalog";

const pageSize = 18;

export default function ProfileAvatarPicker({ name, kids, avatar, items, onChange }: {
  name: string;
  kids?: Profile["kids"];
  avatar: Avatar;
  items: Item[];
  onChange: (avatar: Avatar) => void;
}) {
  const [category, setCategory] = useState<"Ícones" | AvatarCategory>("Ícones");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const artwork = resolveAvatarArtwork(avatar, items);
  const choices = category === "Ícones" ? [] : catalogArtwork(items, category, query, avatar);
  const allCategories = ["Ícones", ...avatarCategories] as const;

  return <fieldset className="avatar-picker">
    <legend>Avatar</legend>
    <div className="avatar-selection" aria-live="polite">
      <ProfileAvatar profile={{ name, avatar, kids }} artwork={artwork}/>
      <span><small>Avatar selecionado</small><strong>{artwork ? catalogTitle(artwork) : "Ícone do Velyon"}</strong></span>
    </div>
    <div className="avatar-categories" role="group" aria-label="Categorias de avatar">
      {allCategories.map(option => <button data-focusable key={option} type="button" aria-pressed={category === option}
        onClick={() => { setCategory(option); setQuery(""); setLimit(pageSize); }}>{option}</button>)}
    </div>

    {category === "Ícones" ? <div className="avatar-options">{avatarOptions.map(option =>
      <button data-focusable key={option} type="button" aria-pressed={avatar === option} aria-label={"Avatar " + option}
        onClick={() => onChange(option)}><ProfileAvatar profile={{ name, avatar: option, kids }}/></button>
    )}</div> : <>
      <input className="avatar-search" aria-label="Buscar capa por título" placeholder="Buscar capa por título" data-focusable
        value={query} onChange={event => { setQuery(event.target.value); setLimit(pageSize); }}/>
      {choices.length ? <div className="avatar-cover-grid">{choices.slice(0, limit).map(item => {
        const selected = typeof avatar !== "string" && avatar.mediaId === item.id;
        const title = catalogTitle(item);
        return <button key={item.id} data-focusable type="button" aria-label={"Avatar de " + title}
          aria-pressed={selected} onClick={() => onChange({ mediaId: item.id })}>
          <ProfileAvatar profile={{ name: title, kids }} artwork={item}/>
          <span className="avatar-cover-title">{title}</span>
          {selected && <span className="avatar-cover-check" aria-hidden="true"><Check size={13}/></span>}
        </button>;
      })}</div> : <p className="avatar-empty" role="status">{query.trim() ? "Nenhuma capa corresponde à busca." :
        kids ? "As capas dos títulos aprovados para o Kids aparecem aqui." : "Nenhuma capa disponível nesta categoria."}</p>}
      {choices.length > limit && <button className="secondary avatar-more" data-focusable type="button"
        onClick={() => setLimit(current => current + pageSize)}>Mostrar mais capas</button>}
    </>}
  </fieldset>;
}
