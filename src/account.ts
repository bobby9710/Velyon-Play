export const accountPreview = import.meta.env.VITE_PROFILE_SYNC === "1" ||
  /-git-preview-(?:v2|email-login)-[a-z0-9-]+\.vercel\.app$/i.test(location.hostname);
let account: string | null = null;
export const currentAccount = () => account;

export async function restoreAccount() {
  const response = await fetch("/api/account", {cache:"no-store", signal:AbortSignal.timeout(5000)});
  if (!response.ok) throw new Error("Conta indisponível nesta prévia.");
  const status = await response.json();
  if (typeof status.available !== "boolean") throw new Error("Conta indisponível nesta prévia.");
  account = status.available && typeof status.account === "string" && /^[a-f0-9]{64}$/.test(status.account)
    ? status.account : null;
  return {available: status.available, account};
}

async function postAccount(action: string, details?: object) {
  const response = await fetch("/api/account?action=" + action, {
    method:"POST", cache:"no-store", signal:AbortSignal.timeout(12000),
    headers:{"Content-Type":"application/json"}, body:JSON.stringify(details ?? {}),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "Não foi possível concluir a operação.");
  }
}

export async function authenticate(action: "login" | "register", email: string, password: string) {
  await postAccount(action, {email, password});
  if (!(await restoreAccount()).account) throw new Error("Não foi possível iniciar a sessão.");
}

export async function accountAction(action: "logout" | "import", code?: string) {
  await postAccount(action, {code});
}
