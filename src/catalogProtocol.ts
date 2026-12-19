// Version 2 is negotiated; the legacy SharedCatalog JSON remains version 1.
import type { Item } from "./catalog.ts";
import type { DriveEdit } from "./driveEdits.ts";
import { parseSharedCatalog, type SharedCatalog } from "./sharedCatalog.ts";

// Accept is already forwarded by the 0.2.25 Android native bridge.
// A custom header would be silently dropped on existing APKs.
export const catalogProtocolHeader = "Accept";
export const catalogProtocolVersion = "application/json; velyon-catalog=2";
export const catalogConflict = "O catálogo mudou em outra sessão. Atualize a lista antes de salvar novamente.";
export const catalogLegacyLimit = "O catálogo ultrapassou o limite deste cliente. Atualize o Velyon Play para acessar o catálogo paginado.";
export const catalogDeltaLimit = "Lote muito grande. Divida a alteração em lotes menores.";
export type CatalogSettings = Pick<SharedCatalog, "featuredIds" | "hiddenShelves" | "shelfOrder">;
type Changes<T> = { upsert: T[]; remove: string[]; order?: string[] };
export type CatalogDelta = {
  format: 2; revision: number;
  items: Changes<Item>; driveEdits: Changes<DriveEdit>;
  hasDriveEdits: boolean; settings: CatalogSettings;
};
export const catalogKinds = ["Filme","Série","Anime","episodic"] as const;
export type CatalogKind = typeof catalogKinds[number];
export type CatalogPage = {
  kind?: CatalogKind;
  scopedQueries?: true;
  searchQueries?: true;
  format: 2; version: 1; revision: number; items: Item[];
  driveEdits?: DriveEdit[]; settings: CatalogSettings; nextCursor: string | null;
};
export type CatalogAck = { format: 2; revision: number };

export const settingsOf = ({featuredIds, hiddenShelves, shelfOrder}: SharedCatalog): CatalogSettings =>
  ({featuredIds, hiddenShelves, shelfOrder});

function changes<T>(before: T[], after: T[], key: (entry: T) => string): Changes<T> {
  const previous = new Map(before.map(row => [key(row), row]));
  const next = new Set(after.map(key));
  const upsert = after.filter(row => JSON.stringify(previous.get(key(row))) !== JSON.stringify(row));
  const remove = before.filter(row => !next.has(key(row))).map(key);
  const defaultOrder = [...before.filter(row => next.has(key(row))).map(key), ...after.filter(row => !previous.has(key(row))).map(key)];
  const actualOrder = after.map(key);
  return {upsert, remove, ...(defaultOrder.some((id,i) => id !== actualOrder[i]) && {order:actualOrder})};
}

export function catalogDelta(before: SharedCatalog, after: SharedCatalog): CatalogDelta {
  return {
    format:2, revision:before.revision,
    items: changes(before.items,after.items,item=>item.id),
    driveEdits: changes(before.driveEdits??[],after.driveEdits??[],edit=>edit.key),
    hasDriveEdits: after.driveEdits !== undefined, settings:settingsOf(after),
  };
}

function applyChanges<T>(before: T[], value: unknown, key: (entry: T) => string): T[] {
  const c = value as Changes<T>;
  if (!c || !Array.isArray(c.upsert) || !Array.isArray(c.remove) ||
      c.upsert.length > 10000 || c.remove.length > 10000) throw new Error("Alteração de catálogo inválida.");
  const rows = new Map(before.map(row=>[key(row),row]));
  const seen = new Set<string>();
  for (const id of c.remove) {
    if (typeof id !== "string" || seen.has(id) || !rows.delete(id)) throw new Error("Remoção inválida.");
    seen.add(id);
  }
  for (const row of c.upsert) {
    if (!row || typeof row !== "object") throw new Error("Alteração inválida.");
    const id = key(row);
    if (typeof id !== "string" || seen.has(id)) throw new Error("Alteração duplicada.");
    seen.add(id); rows.set(id,row);
  }
  if (c.order === undefined) return [...rows.values()];
  if (!Array.isArray(c.order) || c.order.length !== rows.size || new Set(c.order).size !== rows.size ||
      c.order.some(id=>typeof id !== "string" || !rows.has(id))) throw new Error("Ordem do catálogo inválida.");
  return c.order.map(id=>rows.get(id)!);
}

export function applyCatalogDelta(before: SharedCatalog, value: unknown): SharedCatalog {
  const d=value as CatalogDelta;
  if (!d || d.format!==2 || d.revision!==before.revision || typeof d.hasDriveEdits!=="boolean" ||
      !d.settings || typeof d.settings!=="object" || Array.isArray(d.settings)) throw new Error("Alteração de catálogo inválida.");
  const items=applyChanges(before.items,d.items,item=>item.id);
  const edits=applyChanges(before.driveEdits??[],d.driveEdits,edit=>edit.key);
  if (!d.hasDriveEdits && edits.length) throw new Error("Edições do acervo inválidas.");
  return parseSharedCatalog({version:1,revision:before.revision,items,
    ...(d.hasDriveEdits && {driveEdits:edits}),
    featuredIds:d.settings.featuredIds,hiddenShelves:d.settings.hiddenShelves,shelfOrder:d.settings.shelfOrder});
}
