import {gamesAccountAccept} from "./accountStateData";
import { apiFetch, nativeAccountAvailable } from "./apiBase";
import { readProfileIdentity, type ProfileIdentity } from "./profileIdentity";

export const accountPreview = nativeAccountAvailable() || import.meta.env.VITE_PROFILE_SYNC === "1" ||
  /-git-preview-(?:v2|email-login)-[a-z0-9-]+\.vercel\.app$/i.test(location.hostname);
let account: string | null = null;
let accountEmail: string | null = null;
export const currentAccountEmail = () => accountEmail;
export const currentAccount = () => account;

export async function restoreAccount() {
  const response = await apiFetch("/api/account", {headers:{Accept:gamesAccountAccept},cache:"no-store", signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error("Conta indisponível nesta prévia.");
  const status = await response.json();
  if (typeof status.available !== "boolean") throw new Error("Conta indisponível nesta prévia.");
  account = status.available && typeof status.account === "string" && /^[a-f0-9]{64}$/.test(status.account)
    ? status.account : null;
  accountEmail=account && typeof status.email==="string" ? status.email : null;
  return {available: status.available, account, email:accountEmail, profile: readProfileIdentity(status.profile), state: status.state};
}

async function postAccount(action: string, details?: object) {
  const response = await apiFetch("/api/account?action=" + action, {
    method:"POST", cache:"no-store", signal:AbortSignal.timeout(12000),
    headers:{"Content-Type":"application/json"}, body:JSON.stringify(details ?? {}),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "Não foi possível concluir a operação.");
  }
  return response;
}

export async function authenticate(action: "login" | "register", email: string, password: string) {
  await postAccount(action, {email, password});
  const status = await restoreAccount();
  if (!status.account) throw new Error("Não foi possível iniciar a sessão.");
  return status;
}

export async function accountAction(action: "logout" | "import", code?: string) {
  await postAccount(action, {code});
}

export async function changeAccountPassword(currentPassword:string,newPassword:string) {
  await postAccount("password",{currentPassword,newPassword});
}

export async function saveAccountProfile(profile: ProfileIdentity, onlyIfMissing = false) {
  const response = await postAccount("profile", {profile, onlyIfMissing});
  const saved = readProfileIdentity(await response.json());
  if (!saved) throw new Error("Não foi possível carregar o perfil salvo.");
  return saved;
}
