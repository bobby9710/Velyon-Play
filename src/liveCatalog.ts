import type { Item } from "./catalog";
import channels from "../public/live-catalog.json";

export type ChannelScope = "tested" | "rs" | "all";
export const liveCatalog: Item[] = channels.items.map(channel => ({ ...channel, kind: "Canal" }));
const testedIds = new Set(liveCatalog.map(channel => channel.id));
const regionalIds = new Set(channels.items.filter(channel => "region" in channel && channel.region === "RS")
  .map(channel => channel.id));

export function channelInScope(item: Item, scope: ChannelScope) {
  if (item.kind !== "Canal" || item.demo) return false;
  return scope === "all" || (scope === "rs" ? regionalIds.has(item.id) : testedIds.has(item.id));
}
