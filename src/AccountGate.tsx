import { useEffect, useState, type FormEvent } from "react";
import { currentAccount, restoreAccount, signIn } from "./account";
import Velyon from "./Velyon";
import "./account.css";

export default function AccountGate() {
  const [status, setStatus] = useState<"checking" | "ready" | "unavailable" | "signed-in">("checking");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function checkSession() {
    try {
      const result = await restoreAccount();
      setStatus(result.account ? "signed-in" : result.available ? "ready" : "unavailable");
    } catch {
      setStatus("unavailable");
    }
  }

  useEffect(() => {
    void checkSession();
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setSubmitting(true);
    setError("");
    try {
      await signIn(String(data.get("email")), String(data.get("password")));
      form.reset();
      setStatus("signed-in");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível entrar agora.");
    } finally {
      setSubmitting(false);
    }
  }

  if (status === "signed-in" && currentAccount()) return <Velyon/>;
  return <main className="account-screen">
    <section className="account-card" aria-labelledby="account-title">
      <p className="account-brand">Velyon Play</p>
      <h1 id="account-title">Entrar</h1>
      {status === "checking" && <p role="status">Verificando sua sessão…</p>}
      {status === "unavailable" && <>
        <p role="alert">O login está indisponível nesta prévia.</p>
        <button type="button" onClick={() => { setStatus("checking"); void checkSession(); }}>Tentar novamente</button>
      </>}
      {status === "ready" && <form onSubmit={submit} aria-busy={submitting}>
        <label>E-mail<input name="email" type="email" autoComplete="username" autoCapitalize="none" maxLength={254} required /></label>
        <label>Senha<input name="password" type="password" autoComplete="current-password" maxLength={128} required /></label>
        <button type="submit" disabled={submitting}>{submitting ? "Entrando…" : "Entrar"}</button>
        {error && <p role="alert">{error}</p>}
      </form>}
    </section>
  </main>;
}
