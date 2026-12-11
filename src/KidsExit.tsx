import { useState } from "react";
import { exitKids } from "./profiles";

export default function KidsExit() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <form className="kids-exit" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try { await exitKids(pin); }
    catch (cause) { setError((cause as Error).message); setPin(""); }
    finally { setBusy(false); }
  }}>
    <label>PIN do responsável<input autoFocus data-focusable type="password" value={pin} inputMode="numeric"
      autoComplete="off" minLength={4} maxLength={6} required onChange={event => setPin(event.target.value)}/></label>
    <button className="primary" data-focusable disabled={busy}>Confirmar saída</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
