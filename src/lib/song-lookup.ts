import { clipFor, type Clip } from "@/data/clips";
import { listedWord } from "@/lib/jlpt";

const DENY = new Set([
  "test",
  "testing",
  "song",
  "music",
  "random",
  "asdf",
  "qwerty",
  "abc",
  "none",
  "n/a",
  "na",
  "unknown",
  "hello",
  "hi",
  "xxx",
  "aaa",
]);

function looksLikeSong(source: string) {
  const text = source.trim();
  if (text.length < 2 || text.length > 40) return false;
  if (/https?:|www\./i.test(text)) return false;
  if (text.split(/\s+/).length > 5) return false;
  const core = text.replace(/[\s\-_'"’・.!?？！]/g, "");
  if (core.length < 2) return false;
  if (!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9]+$/u.test(core)) return false;
  if (new Set(core).size === 1) return false;
  if (DENY.has(text.toLowerCase())) return false;
  if (/^[a-z]+$/i.test(core) && core.length >= 6 && !/[aeiou]/i.test(core)) return false;
  return true;
}

async function wordKnown(word: string) {
  const text = word.trim();
  if (!text) return false;
  if (listedWord(text)) return true;
  try {
    const res = await fetch(
      `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(text)}`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) return false;
    const body = (await res.json()) as {
      data?: { japanese?: { word?: string; reading?: string }[] }[];
    };
    return (body.data ?? []).some((entry) =>
      (entry.japanese ?? []).some((row) => row.word === text || row.reading === text),
    );
  } catch {
    return false;
  }
}

type Hit = { id: string; title: string; seconds: number | null };

function norm(value: string) {
  return value.toLowerCase().replace(/[\s　・\-_'’"「」『』【】()（）]/g, "");
}

function secondsOf(text: string | undefined) {
  if (!text) return null;
  const parts = text.split(":").map((part) => Number(part));
  if (parts.some((part) => !Number.isInteger(part))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function titleOf(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const title = value as { simpleText?: string; runs?: { text?: string }[] };
  if (title.simpleText) return title.simpleText;
  return (title.runs ?? []).map((run) => run.text ?? "").join("");
}

function collect(node: unknown, hits: Hit[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collect(item, hits);
    return;
  }
  const row = node as Record<string, unknown>;
  if (typeof row.videoId === "string" && row.title) {
    const length = row.lengthText as { simpleText?: string } | undefined;
    hits.push({
      id: row.videoId,
      title: titleOf(row.title),
      seconds: secondsOf(length?.simpleText),
    });
  }
  for (const value of Object.values(row)) collect(value, hits);
}

function windowFor(seconds: number | null): { start: number; end: number } | null {
  if (seconds == null) return { start: 45, end: 75 };
  if (seconds < 50 || seconds > 12 * 60) return null;
  const start = Math.max(15, Math.floor(seconds * 0.35));
  const end = Math.min(seconds - 3, start + 30);
  if (end - start < 15) return null;
  return { start, end };
}

async function searchYoutube(query: string): Promise<Hit[]> {
  const res = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: "2.20241101.00.00", hl: "ja" } },
      query,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const body: unknown = await res.json();
  const hits: Hit[] = [];
  collect(body, hits);
  const seen = new Set<string>();
  return hits.filter((hit) => {
    if (!hit.title || seen.has(hit.id)) return false;
    seen.add(hit.id);
    return true;
  });
}

export async function findSongClip(word: string, source: string): Promise<Clip | null> {
  if (!looksLikeSong(source)) return null;
  if (!(await wordKnown(word))) return null;
  const known = clipFor(source);
  if (known) return known;
  let hits: Hit[] = [];
  try {
    hits = await searchYoutube(`${source.trim()} official`);
  } catch {
    return null;
  }
  const query = norm(source);
  const ranked = hits
    .map((hit) => {
      const title = norm(hit.title);
      if (!title.includes(query)) return null;
      if (/歌ってみた|cover|カバー|reaction|リアクション|カラオケ|karaoke|piano|ピアノ/i.test(hit.title)) {
        return null;
      }
      const span = windowFor(hit.seconds);
      if (!span) return null;
      let score = 1;
      if (/official|公式|music video|\bmv\b|topic/i.test(hit.title)) score += 3;
      return { hit, span, score };
    })
    .filter((hit) => hit != null)
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best) return null;
  return { id: best.hit.id, start: best.span.start, end: best.span.end, title: source.trim() };
}
