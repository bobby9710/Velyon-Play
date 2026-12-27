import type { Item } from "./catalog";
export type EpisodeCues = Pick<Item, "intro" | "creditsStart">;

/** Only verified timestamps, never infer an opening or credits from duration. */
export function validEpisodeCues(cues: EpisodeCues) {
  const { intro, creditsStart } = cues;
  return (intro === undefined || !!intro && Number.isFinite(intro.start) && Number.isFinite(intro.end) &&
    intro.start >= 0 && intro.end > intro.start) &&
    (creditsStart === undefined || Number.isFinite(creditsStart) && creditsStart > 0 &&
      (intro === undefined || creditsStart >= intro.end));
}
export function introTarget(item: EpisodeCues, position: number, duration: number) {
  const intro = item.intro;
  return validEpisodeCues(item) && intro && Number.isFinite(duration) && intro.end < duration &&
    position >= intro.start && position < intro.end ? intro.end : undefined;
}
export function creditsReached(item: EpisodeCues, position: number, duration: number) {
  return validEpisodeCues(item) && item.creditsStart !== undefined && Number.isFinite(duration) &&
    item.creditsStart < duration && position >= item.creditsStart;
}
/** Manual navigation near the end, never evidence of actual credits. */
export function showManualNext(position:number,duration:number){
  return Number.isFinite(position)&&Number.isFinite(duration)&&duration>=180&&
    position>=duration-Math.min(90,duration*.1)&&position<=duration;
}
export function parseEpisodeCues(start: string, end: string, credits: string): EpisodeCues {
  if (!!start.trim() !== !!end.trim()) throw new Error("Preencha o início e o fim da abertura.");
  const result = {
    intro: start.trim() ? { start: Number(start), end: Number(end) } : undefined,
    creditsStart: credits.trim() ? Number(credits) : undefined,
  };
  if (!validEpisodeCues(result)) throw new Error("Confira os tempos da abertura e dos créditos.");
  return result;
}
