import { exportProfile, importProfile } from "./profileTransfer";
import { useState } from "react";
import { activeProfile, createProfile, profiles, switchProfile } from "./profiles";

export default function ProfileSettings() {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  return <>
    <details className="catalog-editor">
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
    </details>
    <details className="catalog-editor">
      <summary data-focusable>Backup do perfil ativo</summary>
      <p>Transfira favoritos, histórico, progresso e preferências para outro dispositivo.</p>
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
    </details>
    {error && <p role="alert">{error}</p>}
  </>;
}
