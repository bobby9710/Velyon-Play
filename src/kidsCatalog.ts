import type { Item } from "./catalog";

const approvalKey = "velyon-kids-approved-media";

export function kidsMediaKey(item: Item) {
  return JSON.stringify([item.id, item.driveId, item.youtubeId, item.stream, item.sources]);
}

export function eligibleForKids(item: Item) {
  return item.kind !== "Canal" && !item.demo && !item.spallaLiveId &&
    !!(item.driveId || item.youtubeId || item.stream || item.sources?.length);
}

export function readKidsApprovals(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(approvalKey) || "[]");
    return Array.isArray(saved) ? saved.filter(value => typeof value === "string") : [];
  } catch { return []; }
}

export function saveKidsApprovals(approvals: string[]) {
  localStorage.setItem(approvalKey, JSON.stringify(approvals));
}

export function kidsItems(local: Item[], shared: Item[], approvals: ReadonlySet<string>, youtube: boolean) {
  const reviewed = [
    ...local.filter(item => approvals.has(kidsMediaKey(item))),
    ...shared.filter(item => item.kidsApproved === true),
  ];
  return reviewed.filter(item => eligibleForKids(item) && (youtube || !item.youtubeId));
}
