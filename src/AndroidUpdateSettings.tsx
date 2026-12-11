import { useState } from "react";
import { checkAndroidUpdate, installAndroidUpdate, supportsAndroidUpdates } from "./androidUpdates";

export default function AndroidUpdateSettings() {
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState("");
  const [message, setMessage] = useState("");
  if (!supportsAndroidUpdates()) return null;

  async function check() {
    setBusy(true);
    setRevision("");
    setMessage("Verificando atualizações…");
    try {
      const next = await checkAndroidUpdate();
      setRevision(next.available ? next.revision ?? "" : "");
      setMessage(next.needsApk ? "Esta versão exige um APK mais recente." : next.available ?
        "Atualização disponível · versão " + next.version : "O Velyon está atualizado.");
    } catch {
      setMessage("Não foi possível buscar atualizações. Confira a conexão e tente novamente.");
    } finally { setBusy(false); }
  }

  async function install() {
    if (!revision) return;
    setBusy(true);
    setMessage("Baixando e verificando a atualização…");
    try {
      await installAndroidUpdate(revision);
      setRevision("");
      setMessage("Reabrindo o Velyon…");
    } catch {
      setRevision("");
      setMessage("Não foi possível aplicar a atualização. Você pode continuar usando o Velyon e buscar novamente.");
    } finally { setBusy(false); }
  }

  return <div className="settings-card">
    <h3>Atualização do app</h3>
    <p>Baixe a versão mais recente da interface e reabra o Velyon neste dispositivo.</p>
    <div className="catalog-editor-actions">
      <button className="secondary" data-focusable disabled={busy} onClick={() => void check()}>Buscar atualizações</button>
      {revision && <button className="primary" data-focusable disabled={busy} onClick={() => void install()}>Atualizar agora</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </div>;
}
