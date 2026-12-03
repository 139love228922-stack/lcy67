import { DeckPlayer } from "@/components/deck-player";

const SONG = "うちゅうのふしぎ";

export function HomeBgm({ active }: { active: boolean }) {
  if (!active) return null;
  return <DeckPlayer videoId="Ps8vxSKsbOc" title={SONG} loop />;
}
