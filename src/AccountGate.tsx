import { useEffect, useState, type FormEvent } from "react";
import { authenticate, currentAccount, restoreAccount } from "./account";
import { clearProfileChoice, restoreMainProfile } from "./profiles";
import Velyon from "./Velyon";
import "./account.css";

export default function AccountGate() {
  const [status, setStatus] = useState<"checking" | "ready" | "unavailable" | "signed-in">("checking");
  const [submitting, setSubmitting] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState("");

  async function checkSession() {
    try {
      const result = await restoreAccount();
      if (result.account) await restoreMainProfile(result.profile);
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
      const result = await authenticate(registering ? "register" : "login", String(data.get("email")), String(data.get("password")));
      await restoreMainProfile(result.profile);
      clearProfileChoice();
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
      <h1 id="account-title">{registering ? "Criar conta" : "Entrar"}</h1>
      {status === "checking" && <p role="status">Verificando sua sessão…</p>}
      {status === "unavailable" && <>
        <p role="alert">O login está indisponível no momento.</p>
        <button type="button" onClick={() => { setStatus("checking"); void checkSession(); }}>Tentar novamente</button>
      </>}
      {status === "ready" && <form onSubmit={submit} aria-busy={submitting}>
        <label>E-mail<input name="email" type="email" autoComplete="username" autoCapitalize="none" maxLength={254} required /></label>
        <label>Senha<input key={String(registering)} name="password" type="password"
          autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 15 : undefined}
          maxLength={128} aria-describedby={registering ? "password-help" : undefined} required /></label>
        {registering && <small id="password-help">Use de 15 a 128 caracteres.</small>}
        <button type="submit" disabled={submitting}>
          {registering ? submitting ? "Criando conta…" : "Criar conta" : submitting ? "Entrando…" : "Entrar"}
        </button>
        <button className="account-switch" type="button" disabled={submitting} onClick={() => {
          setRegistering(!registering);
          setError("");
        }}>{registering ? "Voltar para entrar" : "Criar conta"}</button>
        {error && <p role="alert">{error}</p>}
      </form>}
    </section>
  </main>;
}
