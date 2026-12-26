import { remoteKey, tvPlatform } from "./tvPlatform";

function focusTV(event: KeyboardEvent, node?: Element | null) {
  if (!(node instanceof HTMLElement)) return false;
  event.preventDefault();
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block: "nearest", inline: "nearest" });
  return true;
}

// D-pad moves inside a row should not measure the entire catalogue on each key.
function moveTV(event: KeyboardEvent, key: string, current: HTMLElement) {
  const menu = current.closest(".nav-item");
  if (menu) {
    if (key === "ArrowRight") {
      const main = document.querySelector(".main");
      return focusTV(event, main?.querySelector(".hero .primary, .listing .media-card, .radio-page button, .settings-nav button, .kids-home button, .studio summary") ||
        main?.querySelector(".listing [data-focusable], .header-search"));
    }
    if (key === "ArrowDown") return focusTV(event, menu.nextElementSibling);
    if (key === "ArrowUp") return focusTV(event, menu.previousElementSibling);
    return false;
  }
  const filters = current.closest(".channel-filters");
  if (filters && filters.parentElement?.querySelector(".live-layout")) {
    if (key === "ArrowDown") return focusTV(event, filters.parentElement.querySelector(".channel-card"));
    if (key === "ArrowUp") return focusTV(event, filters.parentElement.querySelector(".guide-settings summary"));
    if (current instanceof HTMLInputElement && current.value &&
        (current.selectionStart !== current.selectionEnd ||
          (key === "ArrowRight" ? current.selectionEnd !== current.value.length : current.selectionStart !== 0))) return false;
    if (key === "ArrowLeft") return focusTV(event, current.previousElementSibling || document.querySelector(".sidebar .nav-item.active"));
    if (key === "ArrowRight") return focusTV(event, current.nextElementSibling?.matches("select") ? current.nextElementSibling : null);
  }
  if (current.matches(".home-poster")) {
    if (key === "ArrowRight") return focusTV(event, current.nextElementSibling);
    if (key === "ArrowLeft") return focusTV(event, current.previousElementSibling ||
      document.querySelector(".sidebar .nav-item.active"));
  }
  const card = current.closest(".media-card");
  if (!card) return false;
  const tile = card.closest(".channel-tile") || card;
  const adjacent = (target: Element | null) => target?.matches(".media-card") ? target : target?.querySelector(".media-card");
  if (card.closest(".schedule-view")) {
    if (key === "ArrowRight") return focusTV(event, tile.querySelector(".channel-info"));
    if (key === "ArrowDown") return focusTV(event, adjacent(tile.nextElementSibling));
    if (key === "ArrowUp") return focusTV(event, adjacent(tile.previousElementSibling) ||
      document.querySelector(".schedule-view .channel-filters input"));
  }
  if (card.closest(".browse-shelf")) {
    if (key === "ArrowRight") return focusTV(event, adjacent(tile.nextElementSibling));
    if (key === "ArrowLeft" && tile.previousElementSibling) return focusTV(event, adjacent(tile.previousElementSibling));
  }
  if (key === "ArrowLeft" && (!tile.previousElementSibling ||
      (tile.previousElementSibling as HTMLElement).offsetTop !== (tile as HTMLElement).offsetTop)) {
    return focusTV(event, document.querySelector(".sidebar .nav-item.active"));
  }
  return false;
}

export function moveDirectionalFocus(event: KeyboardEvent, selector: string) {
  const key = remoteKey(event);
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
  if (selector === "[data-focusable]" && tvPlatform() && document.activeElement instanceof HTMLElement &&
      moveTV(event, key, document.activeElement)) return;
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName ?? "")) return;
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
