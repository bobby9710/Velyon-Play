import { useState } from "react";
import { apiFetch } from "./apiBase";

export default function CloudDriveSettings({onAccess, unlocked}: { onAccess: () => void; unlocked: boolean }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (unlocked) return <div className="catalog-editor">
    <button data-focusable disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        const response = await apiFetch("/api/acervo?lock=1",{method:"POST"});
        if (!response.ok) throw new Error();
        setMessage("");
        onAccess();
      } catch { setMessage("Não foi possível bloquear o acervo."); }
      finally { setBusy(false); }
    }}>Bloquear acervo</button>
    {message && <p role="status">{message}</p>}
  </div>;
  return <form className="catalog-editor" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const code = String(data.get("code") || "");
    const remember = data.has("remember");
    form.reset();
    setBusy(true);
    try {
      const response = await apiFetch("/api/acervo" + (remember ? "?remember=1" : ""), {
        method: "POST",
        headers: {Authorization: "Bearer " + code},
      });
      if (!response.ok) throw new Error();
      setMessage("Acervo desbloqueado.");
      onAccess();
    } catch { setMessage("Não foi possível desbloquear o acervo."); }
    finally { setBusy(false); }
  }}>
    <label>Código do acervo<input required data-focusable name="code" type="password" autoComplete="off"/></label>
    <label><input type="checkbox" name="remember" data-focusable/> Lembrar neste dispositivo por 30 dias</label>
    <button data-focusable disabled={busy}>Desbloquear acervo</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
