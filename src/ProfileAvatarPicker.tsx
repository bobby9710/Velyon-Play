import { Check } from "lucide-react";
import { useState } from "react";
import { characterCategories, characterFor, findCharacters, type CharacterCategory } from "./profileCharacters";
import ProfileAvatar from "./ProfileAvatar";
import { avatarOptions, type Profile, type ProfileAvatar as Avatar } from "./profiles";

const pageSize = 16;
const allCategories = ["Todos", ...characterCategories, "Ícones"] as const;

export default function ProfileAvatarPicker({ name, kids, avatar, onChange }: {
  name: string;
  kids?: Profile["kids"];
  avatar: Avatar;
  onChange: (avatar: Avatar) => void;
}) {
  const [category, setCategory] = useState<"Todos" | "Ícones" | CharacterCategory>("Todos");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const selectedCharacter = typeof avatar === "object" ? characterFor(avatar.characterId, kids) : undefined;
  const choices = category === "Ícones" ? [] : findCharacters(category, query, kids);
  const categories = kids ? allCategories.filter(option => option === "Ícones" || option === "Todos" || findCharacters(option, "", kids).length) : allCategories;

  return <fieldset className="avatar-picker">
    <legend>Avatar</legend>
    <div className="avatar-selection" aria-live="polite">
      <ProfileAvatar profile={{ name, avatar, kids }}/>
      <span><small>Avatar selecionado</small><strong>{selectedCharacter?.name ?? "Ícone do Velyon"}</strong></span>
    </div>
    <div className="avatar-categories" role="group" aria-label="Categorias de avatar">
      {categories.map(option => <button data-focusable key={option} type="button" aria-pressed={category === option}
        onClick={() => { setCategory(option); setQuery(""); setLimit(pageSize); }}>{option}</button>)}
    </div>

    {category === "Ícones" ? <div className="avatar-options">{avatarOptions.map(option =>
      <button data-focusable key={option} type="button" aria-pressed={avatar === option} aria-label={"Avatar " + option}
        onClick={() => onChange(option)}><ProfileAvatar profile={{ name, avatar: option, kids }}/></button>
    )}</div> : <>
      <input className="avatar-search" aria-label="Buscar por personagem ou obra" placeholder="Buscar por personagem ou obra" data-focusable
        value={query} onChange={event => { setQuery(event.target.value); setLimit(pageSize); }}/>
      <p className="avatar-count">{choices.length} avatares</p>
      {choices.length ? <div className="avatar-character-grid">{choices.slice(0, limit).map(character => {
        const selected = selectedCharacter?.id === character.id;
        return <button key={character.id} data-focusable type="button" aria-label={"Avatar de " + character.name}
          aria-pressed={selected} onClick={() => onChange({ characterId: character.id })}>
          <ProfileAvatar profile={{ name: character.name, kids, avatar: { characterId: character.id } }}/>
          <strong>{character.name}</strong>
          {character.title !== character.name && <small>{character.title}</small>}
          {selected && <span className="avatar-character-check" aria-hidden="true"><Check size={13}/></span>}
        </button>;
      })}</div> : <p className="avatar-empty" role="status">Nenhum personagem corresponde à busca.</p>}
      {choices.length > limit && <button className="secondary avatar-more" data-focusable type="button"
        onClick={() => setLimit(current => current + pageSize)}>Mostrar mais personagens</button>}
    </>}
  </fieldset>;
}
