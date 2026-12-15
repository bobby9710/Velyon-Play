const hintKey = "velyon-account-hint";
export const accountPreview = import.meta.env.VITE_PROFILE_SYNC === "1" ||
  /-git-preview-v2-[a-z0-9-]+\.vercel\.app$/i.test(location.hostname);
let account: string | null = null;
export const currentAccount = () => account;

export async function readAccountStatus() {
  const response = await fetch("/api/account",{cache:"no-store",signal:AbortSignal.timeout(5000)});
  if (!response.ok) throw new Error("Conta indisponível nesta prévia.");
  return await response.json() as {available:boolean;account:string|null};
}

export async function restoreAccount() {
  if (!accountPreview) return;
  const url = new URL(location.href);
  const result = url.searchParams.get("conta");
  try {
    if (result === "ok" || localStorage.getItem(hintKey)) {
      const status = await readAccountStatus();
      account = status.account && /^[a-f0-9]{64}$/.test(status.account) ? status.account : null;
      if (account) localStorage.setItem(hintKey,"1");
      else localStorage.removeItem(hintKey);
    }
  } catch { /* A failed session check leaves the guest profile available. */ }
  if (result === "ok") {
    url.searchParams.delete("conta");
    history.replaceState(null,"",url);
  }
}

export async function accountAction(action: "logout"|"import", code?: string) {
  const response = await fetch("/api/account?action=" + action,{
    method:"POST", cache:"no-store", signal:AbortSignal.timeout(12000),
    headers:{"Content-Type":"application/json"},body:JSON.stringify({code}),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "Não foi possível concluir a operação.");
  }
  if (action === "logout") localStorage.removeItem(hintKey);
}
