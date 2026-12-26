import { characterFor } from "./profileCharacters.ts";

export const avatarOptions = ["violeta", "oceano", "menta", "coral", "solar", "rosa"] as const;
export type AvatarSymbol = (typeof avatarOptions)[number];
export type ProfileAvatar = AvatarSymbol | { characterId: string };

export function readAvatar(value: unknown, kids?: boolean): ProfileAvatar | undefined {
  if (typeof value === "object" && value && "characterId" in value &&
      typeof value.characterId === "string" && characterFor(value.characterId, kids)) return { characterId: value.characterId };
  return avatarOptions.find(avatar => avatar === value);
}
export function readProfileIdentity(value: unknown) {
  if (!value || typeof value !== "object" || !("name" in value) || !("avatar" in value) ||
      typeof value.name !== "string") return null;
  const name = value.name.trim();
  const avatar = readAvatar(value.avatar);
  return name && name.length <= 32 && avatar ? {name, avatar} : null;
}

export type ProfileIdentity = NonNullable<ReturnType<typeof readProfileIdentity>>;
