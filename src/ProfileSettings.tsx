import { exportProfile, importProfile } from "./profileTransfer";
import { useState } from "react";
import { activeProfile, createProfile, profiles, switchProfile, kidsYoutubeAllowed, setKidsPin, setKidsYoutubeAllowed } from "./profiles";

export default function ProfileSettings({ onKidsCreated }: { onKidsCreated: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pin, setPin] = useState("");
  const [pinStatus, setPinStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [youtube, setYoutube] = useState(kidsYoutubeAllowed);
  const kids = profiles().find(profile => profile.kids === true);

  return <details className="catalog-editor">
    <summary data-focusable>Perfis neste dispositivo</summary>
    <label>Perfil ativo<select data-focusable value={activeProfile().id}
      onChange={event => switchProfile(event.target.value)}>
      {profiles().map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
    </select></label>
    <form onSubmit={event => {
      event.preventDefault();
      try { createProfile(name); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível criar o perfil."); }
    }}>
      <label>Nome do novo perfil<input data-focusable value={name} onChange={event => setName(event.target.value)}
        maxLength={32} required /></label>
      <button data-focusable type="submit">Criar perfil</button>
    </form>
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setError("");
      setPinStatus("");
      try {
        await setKidsPin(pin);
        if (!kids) {
          const names = new Set(profiles().map(profile => profile.name.toLocaleLowerCase()));
          const available = ["Kids", "Velyon Kids", ...Array.from({length: 8}, (_, i) => "Kids " + (i + 2))];
          createProfile(available.find(name => !names.has(name.toLocaleLowerCase()))!, true);
          onKidsCreated();
        }
        setPin("");
        setPinStatus(kids ? "PIN atualizado." : "Perfil Kids criado.");
      } catch (cause) {
        setError((cause as Error).message);
      } finally { setBusy(false); }
    }}>
      <label>{kids ? "Novo PIN Kids" : "PIN para sair do Kids"}<input data-focusable type="password"
        inputMode="numeric" autoComplete="off" value={pin} minLength={4} maxLength={6} required
        placeholder="4 a 6 números" onChange={event => setPin(event.target.value)} /></label>
      <button data-focusable disabled={busy}>{kids ? "Atualizar PIN" : "Criar perfil Kids"}</button>
      {pinStatus && <p role="status">{pinStatus}</p>}
    </form>
    {kids && <label className="autoplay-setting"><input data-focusable type="checkbox" checked={youtube}
      onChange={event => {
        try {
          setKidsYoutubeAllowed(event.target.checked);
          setYoutube(event.target.checked);
        } catch (cause) { setError((cause as Error).message); }
      }} />Permitir vídeos aprovados do YouTube no Kids</label>}
    {kids && <p>Aprove vídeos do catálogo e do acervo nos detalhes de cada título ou no painel administrativo. O player do YouTube pode sugerir outros vídeos do mesmo canal.</p>}
    <button data-focusable onClick={() => {
      const url = URL.createObjectURL(new Blob([exportProfile()],{type:"application/json"}));
      const link = document.createElement("a");
      link.href = url;
      link.download = "velyon-perfil.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
    }}>Exportar perfil ativo</button>
    <label>Importar dados para o perfil ativo<input data-focusable type="file" accept=".json,application/json" onChange={async event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file || !window.confirm("Aplicar os dados do arquivo ao perfil ativo?")) return;
      try {
        if (file.size > 256000) throw new Error("Arquivo de perfil muito grande.");
        importProfile(await file.text());
        location.reload();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Não foi possível importar o perfil.");
      }
    }}/></label>
    {error && <p role="alert">{error}</p>}
  </details>;
}
