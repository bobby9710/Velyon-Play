import { remoteKey } from "./tvPlatform";

export function moveDirectionalFocus(event: KeyboardEvent, selector: string) {
  const key = remoteKey(event);
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key) ||
      ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName ?? "")) return;

  const elements = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(element =>
    element.getClientRects().length > 0 && element.getBoundingClientRect().width > 0 &&
    getComputedStyle(element).visibility !== "hidden" && !element.hasAttribute("disabled"));
  const current = elements.find(element => element === document.activeElement);
  if (!current) {
    if (elements.length) { event.preventDefault(); elements[0].focus(); }
    return;
  }
  const origin = current.getBoundingClientRect();
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const sign = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  let nearest: HTMLElement | undefined;
  let best = Infinity;
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - origin.left - origin.width / 2;
    const dy = rect.top + rect.height / 2 - origin.top - origin.height / 2;
    const distance = horizontal ? dx : dy;
    if (distance * sign <= 3) continue;
    const score = Math.abs(distance) + 2 * Math.abs(horizontal ? dy : dx);
    if (score < best) { nearest = element; best = score; }
  }
  if (nearest) {
    event.preventDefault();
    nearest.focus();
    nearest.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}
