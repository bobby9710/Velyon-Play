import { parseCatalog } from "./catalogValidation";
import type { Item } from "./catalog";

const key = "velyon-editor-revisions";
type Revisions = { active: Item[] | null; previous: Item[] | null };

export function readRevisions(): Revisions {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved) return {
      active: saved.active === null ? null : validateRevision(saved.active),
      previous: saved.previous === null ? null : validateRevision(saved.previous),
    };
  } catch {}
  return { active: null, previous: null };
}

export function validateRevision(items: unknown) {
  return parseCatalog({ version: 1, items }, new URL(import.meta.env.BASE_URL, location.href).href);
}

export function saveRevisions(revisions: Revisions) {
  localStorage.setItem(key, JSON.stringify(revisions));
}
