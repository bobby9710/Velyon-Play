import audit from "./livePlaybackAudit.json";
import {sourceKey} from "./sourcePreference";
import {liveIdentity} from "./liveIdentity";
import {selectedStation} from "./selectedLive";
import type { Item } from "./catalog";
import {officialStation} from "./officialLive";
import channels from "../public/live-catalog.json";

export type ChannelScope = "curated" | "audited" | "youtube" | "tested" | "official" | "rs" | "open" | "full" | "all";
export const liveCatalog: Item[] = channels.items.map(channel => ({ ...channel, kind: "Canal" }));
const testedIds = new Set(channels.items.filter(channel => !("tested" in channel) || channel.tested).map(channel => channel.id));
const regionalIds = new Set(channels.items.filter(channel => "region" in channel && channel.region === "RS")
  .map(channel => channel.id));

const regionalBroadcastIds = new Set([
  "bandrs.br", "bandriograndedosul.br", "recordguaiba.br", "recordtvrs.br",
  "rbstvportoalegre.br", "rbstvrs.br", "sbtrs.br", "sbtportoalegre.br",
]);
const openBroadcastIds = new Set([
  "recordnews.br@sd", "redebrasil.br@sd", "redevida.br@sd", "tvaparecida.br@sd",
  "tvbrasil.br@sd", "tvcamara.br@sd", "tvcultura.br@sd", "tvjustica.br@sd", "tvsenado.br@sd",
]);

export function auditedLiveSource(item:Item){
 const id=liveIdentity(item.epgId);
 const row=id?(audit.channels as Record<string,{sourceId:string}>)[id]:undefined;
 return !!row&&[item.stream,...(item.sources||[])].some(url=>url&&sourceKey(url)===row.sourceId);
}
export function channelInScope(item: Item, scope: ChannelScope, fullIds: ReadonlySet<string>) {
  if (item.kind !== "Canal" || item.demo) return false;
  switch (scope) {
    case "all": return true;
    case "audited": return auditedLiveSource(item);
    case "youtube": return !!selectedStation(item.selectedLiveId);
    case "curated": return !!selectedStation(item.selectedLiveId)||testedIds.has(item.id)||!!officialStation(item.officialLiveId);
    case "official": return !!officialStation(item.officialLiveId);
    case "rs": return selectedStation(item.selectedLiveId)?.region==="RS" || officialStation(item.officialLiveId)?.region==="RS" || regionalIds.has(item.id) || !!item.epgId &&
      regionalBroadcastIds.has(item.epgId.toLowerCase().split("@")[0]);
    case "full": return fullIds.has(liveIdentity(item.epgId) || item.id);
    case "open": return !!item.epgId && openBroadcastIds.has(item.epgId.toLowerCase());
    case "tested": return testedIds.has(item.id) || !!officialStation(item.officialLiveId);
  }
}
