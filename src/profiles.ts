export type Profile = { id: string; name: string; kids?: true };
const base = { id: "default", name: "Principal" };
const activeKey = "velyon-active-profile";
const parentKey = "velyon-kids-return-profile";
const pinKey = "velyon-kids-pin";
const youtubeKey = "velyon-kids-youtube";

export function profiles(): Profile[] {
  try {
    const saved = JSON.parse(localStorage.getItem("velyon-profiles") || "[]");
    if (Array.isArray(saved)) return [base, ...saved.filter(p =>
      typeof p?.name === "string" && typeof p.id === "string" && /^[a-f0-9-]{36}$/.test(p.id))];
  } catch {}
  return [base];
}

export function activeProfile(): Profile {
  try {
    return profiles().find(profile => profile.id === localStorage.getItem(activeKey)) ?? base;
  } catch { return base; }
}

export function profileKey(key: string) {
  const id = activeProfile().id;
  return id === base.id ? key : "velyon-profile:" + id + ":" + key;
}

export function switchProfile(id: string) {
  const next = profiles().find(profile => profile.id === id);
  if (!next || activeProfile().kids === true) return;
  if (next.kids === true) localStorage.setItem(parentKey, activeProfile().id);
  localStorage.setItem(activeKey, id);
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
  localStorage.setItem(pinKey, salt + ":" + hash);
}

export async function exitKids(pin: string) {
  if (activeProfile().kids !== true) return;
  const [salt, hash] = (localStorage.getItem(pinKey) || "").split(":");
  if (!salt || !hash || !/^\d{4,6}$/.test(pin) || await pinHash(pin, salt) !== hash) {
    throw new Error("PIN incorreto.");
  }
  const parent = profiles().find(profile => profile.id === localStorage.getItem(parentKey) && profile.kids !== true);
  localStorage.setItem(activeKey, parent?.id ?? base.id);
  location.reload();
}

export function kidsYoutubeAllowed() {
  try { return localStorage.getItem(youtubeKey) === "on"; } catch { return false; }
}

export function setKidsYoutubeAllowed(allowed: boolean) {
  if (activeProfile().kids !== true) localStorage.setItem(youtubeKey, allowed ? "on" : "off");
}

export function createProfile(name: string, kids = false) {
  const existing = profiles();
  const value = name.trim();
  if (activeProfile().kids === true) return;
  if (kids && (!localStorage.getItem(pinKey) || existing.some(profile => profile.kids === true))) {
    throw new Error("Configure o PIN e use o perfil Kids existente, se já tiver criado um.");
  }
  if (!value || value.length > 32 || !kids && existing.filter(profile => profile.kids !== true).length >= 8 ||
    existing.some(profile => profile.name.toLocaleLowerCase() === value.toLocaleLowerCase())) {
    throw new Error("Escolha um nome único de até 32 caracteres. O limite é de oito perfis adultos e um Kids.");
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const uuid = hex(bytes);
  const id = uuid.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  const profile = { id, name: value, ...(kids && { kids: true }) };
  localStorage.setItem("velyon-profiles", JSON.stringify([...existing.slice(1), profile]));
  if (!kids) switchProfile(id);
}
