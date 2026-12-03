export type Choice = {
  key: string;
  reading: string;
};

export type Rank = "easy" | "normal" | "hard" | "nightmare";

export type Ask = "choice" | "type" | "reverse";

export type Question = {
  id: number;
  word: string;
  source: string;
  choices: Choice[];
  answer: string;
  rank: Rank;
  ask?: Ask;
  /** Reading shown for reverse questions, or typed for type questions. */
  prompt?: string;
  clip?: { id: string; start: number; end: number; title: string } | null;
};

export const RANKS: Record<Rank, { label: string; points: number }> = {
  easy: { label: "EASY", points: 100 },
  normal: { label: "NORMAL", points: 200 },
  hard: { label: "HARD", points: 400 },
  nightmare: { label: "NIGHTMARE", points: 800 },
};

function q(
  id: number,
  rank: Rank,
  word: string,
  source: string,
  answer: string,
  readings: string[],
): Question {
  const keys = ["A", "B", "C", "D", "E"];
  return {
    id,
    rank,
    word,
    source,
    answer,
    choices: readings.map((reading, index) => ({
      key: keys[index] ?? String(index + 1),
      reading,
    })),
  };
}

/** Readings and sources are kept as given. Two items were both numbered 23. */
export const QUESTIONS: Question[] = [
  q(1, "nightmare", "山桜桃梅", "ただ君に晴れ", "B", ["やくらとめ", "ゆすらうめ", "うすらうめ", "やくらとね"]),
  q(2, "easy", "錆びた", "ただ君に晴れ", "A", ["さびた", "しびた", "すびた", "せびた", "そびた"]),
  q(3, "normal", "水溜り", "又三郎", "C", ["みずたかり", "みずたこり", "みずたまり", "すいるうく"]),
  q(4, "hard", "胡桃", "又三郎", "A", ["くるみ", "ぐるみ", "ぐるい", "くるい", "hutao"]),
  q(5, "hard", "脊髄反射", "脳裏上のcracker", "D", [
    "せくずいはんしゃ",
    "せずいはんしゃ",
    "せぎずいはんしゃ",
    "せきずいはんしゃ",
    "ぜずいはんせ",
  ]),
  q(6, "normal", "透かし", "脳裏上のcracker", "C", ["とうかし", "りかし", "すかし", "どうかし"]),
  q(7, "hard", "嗤う", "marshall maximizer", "C", ["くするう", "ぶするう", "わらう", "からう"]),
  q(8, "normal", "焦がした", "marshall maximizer", "C", ["ごがした", "ひがした", "こがした", "れがした"]),
  q(9, "hard", "文脈", "hallucination", "E", ["むんやく", "むんみゃく", "ふんやく", "ぶんやく", "ぶんみゃく"]),
  q(10, "normal", "舌打ち", "昼鳶", "D", ["ちたうち", "しだうち", "ちだうち", "したうち"]),
  q(11, "nightmare", "箍外して", "逆光", "A", ["たがはずして", "だかはずして", "たがばすして", "だかはずして"]),
  q(12, "easy", "合図", "かくれんば", "A", ["あいず", "あいす", "あるず", "あいす"]),
  q(13, "easy", "沈んだ", "burikinodance", "C", ["きずんだ", "きすんだ", "しずんだ", "ぎすんだ"]),
  q(14, "hard", "腹這い", "burikinodance", "A", ["はらばい", "はたばい", "はまばい", "はかはい", "ふくぜい"]),
  q(15, "easy", "斜めの", "burikinodance", "A", ["ななめの", "なまめの", "ならめの", "なわめの"]),
  q(16, "hard", "説法", "burikinodance", "B", ["せきょう", "せっぽう", "ぜきゅう", "せぽう"]),
  q(17, "nightmare", "竜胆", "burikinodance", "D", ["じんどう", "りんほう", "りんぼう", "りんどう"]),
  q(18, "nightmare", "咽び泣き", "burikinodance", "D", ["むすびまき", "くすびなき", "むくびまき", "むせびなき"]),
  q(19, "nightmare", "踵", "burikinodance", "C", ["ひびず", "ひひす", "きびす", "きぎず", "ぞう"]),
  q(20, "normal", "真似事", "初音ミクの消失", "A", ["まねごと", "しんじず", "ほんどじず", "まへこど", "ずとまよ"]),
  q(21, "easy", "被る", "青春complex", "B", ["べる", "かぶる", "まふる", "あぼる"]),
  q(22, "hard", "風博士", "akanesasu", "A", ["かぜはかせ", "かぜわはせ", "かぜのかせ", "かぜなはぜ"]),
  q(23, "hard", "見栄張", "taidada", "C", ["みえてん", "みえじょう", "みえはってん", "みえはっべん", "げうぇじょう"]),
  q(24, "easy", "済んだ", "medianoche", "A", ["すんだ", "ずんだ", "じんだ", "しんだ"]),
];

export function songList(questions: Question[] = QUESTIONS): { name: string; count: number }[] {
  const order: string[] = [];
  const counts = new Map<string, number>();
  for (const question of questions) {
    if (!counts.has(question.source)) order.push(question.source);
    counts.set(question.source, (counts.get(question.source) ?? 0) + 1);
  }
  return order.map((name) => ({ name, count: counts.get(name) ?? 0 }));
}

export function maxScore(questions: Question[]) {
  return questions.reduce((sum, question) => sum + RANKS[question.rank].points, 0);
}
