import { DeckPlayer } from "@/components/deck-player";
import { clipFor, type Clip } from "@/data/clips";

export function ClipPlayer({ source, clip }: { source: string; clip?: Clip | null }) {
  const found = clip ?? clipFor(source);
  if (!found) return null;
  return <DeckPlayer videoId={found.id} title={found.title} start={found.start} end={found.end} />;
}
