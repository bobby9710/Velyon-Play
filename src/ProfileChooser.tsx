import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { moveDirectionalFocus } from "./directionalFocus";
import ProfileAvatar from "./ProfileAvatar";
import ProfileAvatarPicker from "./ProfileAvatarPicker";
import { resolveAvatarArtwork } from "./catalogAvatars";
import { readRevisions } from "./catalogRevisions";
import { kidsItems, readKidsApprovals } from "./kidsCatalog";
import { useCatalog } from "./remoteCatalog";
import { useSharedCatalog } from "./useSharedCatalog";
import { isCompleteTitle } from "./vodCatalog";
import { activeProfile, createProfile, editProfile, profiles, type Profile, type ProfileAvatar as Avatar } from "./profiles";
import { initTV, remoteKey, tvPlatform } from "./tvPlatform";

const icon = import.meta.env.BASE_URL + "favicon.svg";

type Props = {
  initiallyManaging: boolean;
  onResume: () => void;
  onSelect: (id: string) => void;
};

export default function ProfileChooser({ initiallyManaging, onResume, onSelect }: Props) {
  const [entries, setEntries] = useState(profiles);
  const [managing, setManaging] = useState(initiallyManaging);
  const [editing, setEditing] = useState<Profile | "new">();
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<Avatar>("violeta");
  const [error, setError] = useState("");
  const root = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { items: installed } = useCatalog();
  const { catalog: shared } = useSharedCatalog();
  const [localRevision] = useState(() => readRevisions().active);
  const avatarSources = useMemo(() => {
    const local = (localRevision ?? installed).filter(isCompleteTitle);
    const published = shared?.items ?? [];
    return {
      adult: [...local, ...published],
      kids: kidsItems(local, published, new Set(readKidsApprovals()), true),
    };
  }, [installed, localRevision, shared]);
  const currentProfile = activeProfile().id;
  const canAdd = entries.filter(profile => profile.kids !== true).length < 8;

  function startEditor(profile: Profile | "new") {
    setError("");
    setName(profile === "new" ? "" : profile.name);
    setAvatar(profile === "new" ? "violeta" : profile.avatar ?? (profile.kids ? "menta" : "violeta"));
    setEditing(profile);
  }

  function back() {
    if (editing) setEditing(undefined);
    else if (managing) setManaging(false);
    else onResume();
  }

  useEffect(() => {
    initTV();
    window.scrollTo(0, 0);
    if (tvPlatform()) root.current?.querySelector<HTMLElement>("[data-focusable]")?.focus();
    else title.current?.focus({ preventScroll: true });
  }, [editing, managing]);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const key = remoteKey(event);
      if (key === "Escape" || key === "GoBack") { event.preventDefault(); back(); }
      else moveDirectionalFocus(event, ".profiles-screen [data-focusable]");
    };
    window.addEventListener("keydown", keys);
    let active = true;
    const native = Capacitor.isNativePlatform() ? NativeApp.addListener("backButton", () => { if (active) back(); }) : undefined;
    return () => {
      active = false;
      window.removeEventListener("keydown", keys);
      void native?.then(listener => listener.remove());
    };
  }, [editing, managing, onResume]);

  return <main className="profiles-screen" ref={root}>
    <div className="profiles-brand"><img src={icon} alt=""/> Velyon <b>Play</b></div>
    <div className="profiles-content">
      <h1 tabIndex={-1} ref={title}>{editing === "new" ? "Adicionar perfil" : editing ? "Editar perfil" :
        managing ? "Gerenciar perfis" : "Quem vai assistir?"}</h1>
      {editing ? <form className="profile-editor" onSubmit={event => {
        event.preventDefault();
        setError("");
        try {
          if (editing === "new") createProfile(name, false, { avatar, activate: false });
          else editProfile(editing.id, name, avatar);
          setEntries(profiles());
          setEditing(undefined);
        } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar o perfil."); }
      }}>
        <label>Nome do perfil<input data-focusable required maxLength={32} value={name} onChange={event => setName(event.target.value)}/></label>
        <ProfileAvatarPicker name={name} kids={editing === "new" ? undefined : editing.kids} avatar={avatar}
          items={editing !== "new" && editing.kids ? avatarSources.kids : avatarSources.adult} onChange={setAvatar}/>
        {error && <p className="profile-error" role="alert">{error}</p>}
        <div className="profile-actions">
          <button data-focusable type="submit" className="primary">Salvar perfil</button>
          <button data-focusable type="button" className="secondary" onClick={back}>Cancelar</button>
        </div>
      </form> : <>
        <div className="profile-grid">{entries.map(profile =>
          <button className="profile-tile" data-focusable key={profile.id} type="button"
            aria-label={(managing ? "Editar perfil " : "Usar perfil ") + profile.name}
            onClick={() => managing ? startEditor(profile) : onSelect(profile.id)}>
            <span className="profile-avatar-wrap"><ProfileAvatar profile={profile}
              artwork={resolveAvatarArtwork(profile.avatar, profile.kids ? avatarSources.kids : avatarSources.adult)}/>{managing &&
              <span className="profile-edit-icon"><Pencil size={15} aria-hidden="true"/></span>}</span>
            <strong>{profile.name}</strong>
            {profile.kids ? <small>Infantil</small> : profile.id === currentProfile && <small>Perfil atual</small>}
          </button>
        )}{canAdd && <button type="button" data-focusable className="profile-tile profile-add"
          onClick={() => startEditor("new")}>
          <span className="profile-avatar" aria-hidden="true"><Plus/></span><strong>Adicionar perfil</strong>
        </button>}</div>
        <div className="profile-actions">
          <button data-focusable type="button" className={managing ? "primary" : "secondary"} onClick={() => setManaging(!managing)}>
            {managing ? "Concluir" : "Gerenciar perfis"}
          </button>
          <button data-focusable type="button" className="profile-back" onClick={onResume}><ArrowLeft size={17}/> Voltar ao Velyon</button>
        </div>
      </>}
    </div>
  </main>;
}
