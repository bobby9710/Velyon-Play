export type Profile = { id: string; name: string };
const base = { id: "default", name: "Principal" };

export function profiles(): Profile[] {
  try {
    const saved = JSON.parse(localStorage.getItem("velyon-profiles") || "[]");
    if (Array.isArray(saved)) return [base, ...saved.filter(p =>
      typeof p?.name === "string" && typeof p.id === "string" && /^[a-f0-9-]{36}$/.test(p.id))];
  } catch {}
  return [base];
}

export function activeProfile() {
  const available = profiles();
  return available.find(profile => profile.id === localStorage.getItem("velyon-active-profile")) ?? base;
}

export function profileKey(key: string) {
  try {
    const id = activeProfile().id;
    return id === base.id ? key : "velyon-profile:" + id + ":" + key;
  } catch { return key; }
}

export function switchProfile(id: string) {
  localStorage.setItem("velyon-active-profile", id);
  location.reload();
}

export function createProfile(name: string) {
  const existing = profiles();
  const value = name.trim();
  if (!value || value.length > 32 || existing.length >= 8 ||
    existing.some(profile => profile.name.toLocaleLowerCase() === value.toLocaleLowerCase())) {
    throw new Error("Escolha um nome único de até 32 caracteres. O limite é de oito perfis.");
  }
  const id = crypto.randomUUID();
  localStorage.setItem("velyon-profiles", JSON.stringify([...existing.slice(1), {id, name:value}]));
  switchProfile(id);
}
