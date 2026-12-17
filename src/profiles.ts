import { accountStateEnabled, flushAccountState } from "./accountState";
import { currentAccount, saveAccountProfile } from "./account";

import { readAvatar, readProfileIdentity, type ProfileAvatar, type ProfileIdentity } from "./profileIdentity";
export { avatarOptions, type ProfileAvatar } from "./profileIdentity";

export type Profile = { id: string; name: string; kids?: true; avatar?: ProfileAvatar };
const rosterKey = "velyon-profiles";
const basePreferencesKey = "velyon-main-profile";
const chosenKey = "velyon-profile-chosen";
const base = { id: "default", name: "Principal" };
const activeKey = "velyon-active-profile";
const parentKey = "velyon-kids-return-profile";
const pinKey = "velyon-kids-pin";
const youtubeKey = "velyon-kids-youtube";

function accountKey(key: string) {
  const account = currentAccount();
  return account ? "velyon-account:" + account + ":" + key : key;
}

export function profiles(): Profile[] {
  let main: Profile = base;
  try {
    const saved = JSON.parse(localStorage.getItem(accountKey(basePreferencesKey)) || "null");
    if (typeof saved?.name === "string" && saved.name.trim()) {
      main = { ...base, name: saved.name, avatar: readAvatar(saved.avatar) };
    }
  } catch {}
  try {
    const saved = JSON.parse(localStorage.getItem(accountKey(rosterKey)) || "[]");
    if (Array.isArray(saved)) return [main, ...saved.filter(p =>
      typeof p?.name === "string" && typeof p.id === "string" && /^[a-f0-9-]{36}$/.test(p.id))
      .map(p => ({ ...p, avatar: readAvatar(p.avatar, p.kids === true) }))];
  } catch {}
  return [main];
}

export function activeProfile(): Profile {
  try {
    const available = profiles();
    return available.find(profile => profile.id === localStorage.getItem(accountKey(activeKey))) ?? available[0];
  } catch { return base; }
}

export function profileKey(key: string) {
  const id = activeProfile().id;
  return accountKey(id === base.id ? key : "velyon-profile:" + id + ":" + key);
}

export async function restoreMainProfile(remote: ProfileIdentity | null) {
  const account = currentAccount();
  if (!account) return;
  const local = readProfileIdentity(profiles()[0]);
  const profile = remote ?? (local ? await saveAccountProfile(local, true) : null);
  if (profile && currentAccount() === account) {
    localStorage.setItem(accountKey(basePreferencesKey), JSON.stringify(profile));
  }
}

export function needsMainProfileSetup() {
  const main = profiles()[0];
  return !!currentAccount() && !main.avatar && activeProfile().kids !== true;
}

export function shouldChooseProfile() {
  if (activeProfile().kids === true || (!currentAccount() && profiles().length < 2)) return false;
  try { return sessionStorage.getItem(accountKey(chosenKey)) !== "1"; } catch { return true; }
}

export function rememberProfileChoice() {
  try { sessionStorage.setItem(accountKey(chosenKey), "1"); } catch {}
}

export function clearProfileChoice() {
  try { sessionStorage.removeItem(accountKey(chosenKey)); } catch {}
}

const arrivalKey = "velyon-profile-arrival";
const switchingKey = "velyon-switching-profile";

export function consumeProfileSwitch() {
  try {
    const switching = sessionStorage.getItem(switchingKey) === "1";
    sessionStorage.removeItem(switchingKey);
    return switching;
  } catch { return false; }
}

export function pendingProfileArrival() {
  try { return sessionStorage.getItem(accountKey(arrivalKey)) === activeProfile().id; }
  catch { return false; }
}

export function clearProfileArrival() {
  try { sessionStorage.removeItem(accountKey(arrivalKey)); } catch {}
}

export async function switchProfile(id: string) {
  try {
    if(accountStateEnabled()&&activeProfile().id==="default")await (await import("./profileSync")).flushProfileSync();
    await flushAccountState();
  } catch { /* Local data is retained for retry. */ }
  const next = profiles().find(profile => profile.id === id);
  if (!next || activeProfile().kids === true) return;
  if (next.kids === true) localStorage.setItem(accountKey(parentKey), activeProfile().id);
  localStorage.setItem(accountKey(activeKey), id);
  rememberProfileChoice();
  try {
    sessionStorage.setItem(accountKey(arrivalKey), id);
    sessionStorage.setItem(switchingKey, "1");
  } catch {}
  location.reload();
}

const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");

async function pinHash(pin: string, salt: string) {
  if (!crypto.subtle) throw new Error("O PIN Kids precisa de um navegador ou aplicativo compatível.");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 100_000,
  }, key, 256)));
}

export async function setKidsPin(pin: string) {
  if (activeProfile().kids === true) throw new Error("Abra um perfil adulto para alterar o PIN.");
  if (!/^\d{4,6}$/.test(pin)) throw new Error("Escolha um PIN de 4 a 6 números.");
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await pinHash(pin, salt);
  if (activeProfile().kids === true) return;
  localStorage.setItem(accountKey(pinKey), salt + ":" + hash);
}

export async function exitKids(pin: string) {
  if (activeProfile().kids !== true) return;
  const [salt, hash] = (localStorage.getItem(accountKey(pinKey)) || "").split(":");
  if (!salt || !hash || !/^\d{4,6}$/.test(pin) || await pinHash(pin, salt) !== hash) {
    throw new Error("PIN incorreto.");
  }
  try { await flushAccountState(); } catch {}
  const parent = profiles().find(profile => profile.id === localStorage.getItem(accountKey(parentKey)) && profile.kids !== true);
  localStorage.setItem(accountKey(activeKey), parent?.id ?? base.id);
  clearProfileChoice();
  location.reload();
}

export function kidsYoutubeAllowed() {
  try { return currentAccount() ? localStorage.getItem(accountKey(youtubeKey)) === "on" : localStorage.getItem(accountKey(youtubeKey)) !== "off"; } catch { return true; }
}

export function setKidsYoutubeAllowed(allowed: boolean) {
  if (activeProfile().kids !== true) localStorage.setItem(accountKey(youtubeKey), allowed ? "on" : "off");
}

function validateProfileName(name: string, except?: string) {
  const value = name.trim();
  if (!value || value.length > 32) throw new Error("Use um nome de 1 a 32 caracteres.");
  if (profiles().some(profile => profile.id !== except && profile.name.toLocaleLowerCase() === value.toLocaleLowerCase())) {
    throw new Error("Já existe um perfil com esse nome.");
  }
  return value;
}

export async function editProfile(id: string, name: string, avatar: ProfileAvatar) {
  if (activeProfile().kids === true) throw new Error("Abra um perfil adulto para editar perfis.");
  const existing = profiles();
  const profile = existing.find(entry => entry.id === id);
  if (!profile) throw new Error("Perfil indisponível neste dispositivo.");
  const value = validateProfileName(name, id);
  if (!readAvatar(avatar, profile.kids)) throw new Error("Avatar indisponível.");
  if (id === base.id) {
    const identity = {name: value, avatar};
    const saved = currentAccount() ? await saveAccountProfile(identity) : identity;
    localStorage.setItem(accountKey(basePreferencesKey), JSON.stringify(saved));
  } else {
    localStorage.setItem(accountKey(rosterKey), JSON.stringify(existing.slice(1).map(entry =>
      entry.id === id ? { ...entry, name: value, avatar } : entry)));
  }
  await flushAccountState();
}

export async function createProfile(name: string, kids = false, options?: { avatar: ProfileAvatar; activate: boolean }) {
  const existing = profiles();
  if (activeProfile().kids === true) return;
  const value = validateProfileName(name);
  if (kids && (!localStorage.getItem(accountKey(pinKey)) || existing.some(profile => profile.kids === true))) {
    throw new Error("Configure o PIN e use o perfil Kids existente, se já tiver criado um.");
  }
  if (!kids && existing.filter(profile => profile.kids !== true).length >= 8) {
    throw new Error("O limite é de oito perfis adultos neste dispositivo.");
  }
  if (options && !readAvatar(options.avatar, kids)) throw new Error("Avatar indisponível.");
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const uuid = hex(bytes);
  const id = uuid.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  const profile = { id, name: value, ...(kids && { kids: true }), avatar: options?.avatar };
  localStorage.setItem(accountKey(rosterKey), JSON.stringify([...existing.slice(1), profile]));
  await flushAccountState();
  if (!kids && options?.activate !== false) void switchProfile(id);
}

export function kidsAge(id:string){
  try{
    const value=Number(localStorage.getItem(accountKey("kids-shorts-age:"+id)));
    return Number.isInteger(value)&&value>=0&&value<=3?value:0;
  }catch{return 0}
}
export async function saveKidsAge(id:string,value:number){
  if(activeProfile().kids || !profiles().some(p=>p.kids&&p.id===id)||!Number.isInteger(value)||value<0||value>3)throw new Error("Faixa etária inválida.");
  localStorage.setItem(accountKey("kids-shorts-age:"+id),String(value));
  await flushAccountState();
}
