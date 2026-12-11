import { useState } from "react";

export default function CloudDriveSettings({onAccess}: { onAccess: () => void }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return <form className="catalog-editor" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const code = String(new FormData(form).get("code") || "");
    form.reset();
    setBusy(true);
    try {
      const response = await fetch("/api/acervo", {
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
    <button data-focusable disabled={busy}>Desbloquear acervo</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
