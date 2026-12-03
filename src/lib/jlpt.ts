import type { Rank } from "@/data/questions";
import { JLPT_KANJI, JLPT_WORDS } from "@/data/jlpt-levels";

export type LevelTip = {
  n: number;
  rank: Rank;
  guess: boolean;
};

function rankFor(n: number): Rank {
  if (n <= 1) return "nightmare";
  if (n === 2) return "hard";
  if (n === 3) return "normal";
  return "easy";
}

export function suggestRank(word: string): LevelTip | null {
  const text = word.trim();
  if (!text) return null;
  const exact = JLPT_WORDS[text];
  if (exact) return { n: exact, rank: rankFor(exact), guess: false };
  let hardest: number | null = null;
  for (const char of text) {
    const level = JLPT_KANJI[char];
    if (level == null) continue;
    if (hardest == null || level < hardest) hardest = level;
  }
  if (hardest == null) return null;
  return { n: hardest, rank: rankFor(hardest), guess: true };
}

export function listedWord(word: string) {
  return JLPT_WORDS[word.trim()] != null;
}
