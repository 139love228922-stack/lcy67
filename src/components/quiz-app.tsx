import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { RotateCcw, Shuffle } from "lucide-react";
import { QUESTIONS, RANKS, songList, type Ask, type Question, type Rank } from "@/data/questions";
import { clipFor } from "@/data/clips";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { UserButton } from "@/lib/auth/gates";
import {
  getProgress,
  hideSeed,
  listPool,
  listReports,
  listSeedEdits,
  reportQuestion,
  resolveReport,
  savePoolQuestion,
  saveProgress,
  saveSeed,
  type PoolQuestion,
  type ReportRow,
  type SeedEdit,
} from "@/lib/pool.functions";
import { logPlay, myAccess } from "@/lib/admin.functions";
import { ClipPlayer } from "@/components/clip-player";
import { AccountGate } from "@/components/account-gate";
import { HomeBgm } from "@/components/home-bgm";
import { PoolDesk } from "@/components/pool-desk";
import { RankBoard } from "@/components/rank-board";
import { suggestRank } from "@/lib/jlpt";
import { playMark } from "@/lib/sfx";
import { toRomaji } from "@/lib/romaji";
import { useI18n, LangSwitch } from "@/lib/i18n";

const BEST_KEY = "yomiate-best-v2";
const MISS_KEY = "yomiate-misses-v1";
const POOL_KEY = "yomiate-pool-v1";
const TIMEOUT = "TIMEOUT";

type Best = { score: number };

const LIMITS: { key: string; sec: number | null }[] = [
  { key: "sec15", sec: 15 },
  { key: "sec30", sec: 30 },
  { key: "sec45", sec: 45 },
  { key: "min1", sec: 60 },
  { key: "noLimit", sec: null },
];

const RANK_TEXT: Record<Rank, string> = {
  easy: "text-ez",
  normal: "text-mid",
  hard: "text-hard",
  nightmare: "text-night",
};

const RANK_BORDER: Record<Rank, string> = {
  easy: "border-ez",
  normal: "border-mid",
  hard: "border-hard",
  nightmare: "border-night",
};

type Deck = {
  label: string;
  questions: Question[];
  full: boolean;
  revise: boolean;
  romaji: boolean;
  limitSec: number | null;
  counts: boolean;
};

type Tab = "play" | "words" | "rank";
type Amount = "25" | "50" | "75" | "100" | "custom";
type Phase = "home" | "play" | "done";

function withSeeds(edits: SeedEdit[]) {
  const keys = ["A", "B", "C", "D", "E", "F"];
  return QUESTIONS.flatMap((question) => {
    const edit = edits.find((row) => row.seedId === question.id);
    if (edit?.deleted) return [];
    if (!edit) return [question];
    return [
      {
        ...question,
        word: edit.word || question.word,
        source: edit.source || question.source,
        rank: edit.rank,
        answer: edit.answer,
        ask: edit.ask,
        prompt: edit.prompt,
        choices: edit.choices.map((reading, index) => ({
          key: keys[index] ?? String(index + 1),
          reading,
        })),
      },
    ];
  });
}

function sliceAmount(questions: Question[], amount: Amount, customN: number) {
  if (amount === "100" || questions.length === 0) return questions;
  const wanted =
    amount === "custom" ? customN : Math.max(1, Math.round((questions.length * Number(amount)) / 100));
  const count = Math.min(questions.length, Math.max(1, wanted || 1));
  return shuffle(questions).slice(0, count);
}

function shuffle<T>(items: T[]): T[] {
  const next = items.slice();
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const current = next[i];
    next[i] = next[j];
    next[j] = current;
  }
  return next;
}

function shuffleChoices(questions: Question[]) {
  const keys = ["A", "B", "C", "D", "E", "F"];
  return questions.map((question) => {
    if ((question.ask ?? "choice") === "type") return question;
    const correct = question.choices.find((choice) => choice.key === question.answer)?.reading;
    const readings = shuffle(question.choices.map((choice) => choice.reading));
    const choices = readings.map((reading, index) => ({
      key: keys[index] ?? String(index + 1),
      reading,
    }));
    const answer = choices.find((choice) => choice.reading === correct)?.key ?? question.answer;
    return { ...question, choices, answer };
  });
}

function loadBest(): Best | null {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Best;
    if (typeof parsed.score !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadPoolCache(): PoolQuestion[] {
  try {
    const raw = localStorage.getItem(POOL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PoolQuestion[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function loadMisses(): number[] | null {
  try {
    const raw = localStorage.getItem(MISS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || !parsed.every((id) => typeof id === "number")) return null;
    return parsed;
  } catch {
    return null;
  }
}

function speedRate(elapsedMs: number, limitSec: number | null) {
  if (limitSec == null) return 0.7;
  const span = limitSec * 1000;
  const used = Math.min(Math.max(elapsedMs, 0), span);
  return 1 - 0.3 * (used / span);
}

function earnedPoints(
  question: Question,
  pick: string | null,
  elapsedMs: number,
  limitSec: number | null,
) {
  if (pick !== question.answer) return 0;
  return Math.round(RANKS[question.rank].points * speedRate(elapsedMs, limitSec));
}

function tally(
  questions: Question[],
  picks: (string | null)[],
  elapsed: number[],
  limitSec: number | null,
) {
  return questions.reduce((sum, question, index) => {
    return sum + earnedPoints(question, picks[index] ?? null, elapsed[index] ?? 0, limitSec);
  }, 0);
}

function capScore(questions: Question[], limitSec: number | null) {
  const rate = limitSec == null ? 0.7 : 1;
  return questions.reduce((sum, question) => sum + Math.round(RANKS[question.rank].points * rate), 0);
}

function countCorrect(questions: Question[], picks: (string | null)[]) {
  return questions.reduce((sum, question, index) => {
    return sum + (picks[index] === question.answer ? 1 : 0);
  }, 0);
}

function toPlayable(question: PoolQuestion): Question {
  const keys = ["A", "B", "C", "D", "E", "F"];
  return {
    id: 10000 + question.id,
    word: question.word,
    source: question.source,
    rank: question.rank,
    answer: question.answer,
    ask: question.ask,
    prompt: question.prompt,
    choices: question.choices.map((reading, index) => ({
      key: keys[index] ?? String(index + 1),
      reading,
    })),
    clip: question.clip,
  };
}

export function QuizApp() {
  const { t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const [gate, setGate] = useState(false);
  const [pool, setPool] = useState<PoolQuestion[]>([]);
  const [phase, setPhase] = useState<Phase>("home");
  const [deck, setDeck] = useState<Deck | null>(null);
  const [index, setIndex] = useState(0);
  const [picks, setPicks] = useState<(string | null)[]>([]);
  const [elapsed, setElapsed] = useState<number[]>([]);
  const [leftMs, setLeftMs] = useState<number | null>(null);
  const [best, setBest] = useState<Best | null>(null);
  const [missIds, setMissIds] = useState<number[] | null>(null);
  const [limitSec, setLimitSec] = useState<number | null>(60);
  const [romaji, setRomaji] = useState(false);
  const [banned, setBanned] = useState(false);
  const [tab, setTab] = useState<Tab>("play");
  const [amount, setAmount] = useState<Amount>("100");
  const [customN, setCustomN] = useState(10);
  const [edits, setEdits] = useState<SeedEdit[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const owner = user?.primaryEmail?.toLowerCase() === "139love228922@gmail.com";
  const startedAt = useRef(0);
  const picksRef = useRef(picks);
  picksRef.current = picks;

  useEffect(() => {
    if (!isPending && !user) setGate(true);
  }, [isPending, user]);

  useEffect(() => {
    if (!user) return;
    myAccess()
      .then((access) => setBanned(access.banned))
      .catch(() => {});
  }, [user?.id]);

  function play(start: () => void) {
    if (!user) {
      setGate(true);
      return;
    }
    void myAccess()
      .then((access) => {
        if (access.banned) {
          setBanned(true);
          return;
        }
        start();
      })
      .catch(() => start());
  }

  function reloadPool() {
    const cached = loadPoolCache();
    if (cached.length) setPool(cached);
    listPool()
      .then(async (rows) => {
        if (rows.length) {
          localStorage.setItem(POOL_KEY, JSON.stringify(rows));
          setPool(rows);
          return;
        }
        if (!cached.length || !user) {
          setPool(rows);
          return;
        }
        for (const question of cached) {
          await savePoolQuestion({
            data: {
              word: question.word,
              source: question.source,
              rank: question.rank,
              answer: question.answer,
              choices: question.choices,
            },
          });
        }
        const restored = await listPool();
        localStorage.setItem(POOL_KEY, JSON.stringify(restored));
        setPool(restored);
      })
      .catch(() => {
        if (cached.length) setPool(cached);
      });
  }

  useEffect(() => {
    setBest(loadBest());
    setMissIds(loadMisses());
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getProgress()
      .then((remote) => {
        if (cancelled) return;
        const localBest = loadBest()?.score ?? 0;
        const localMiss = loadMisses();
        const bestScore = Math.max(remote.bestScore, localBest);
        const missIds = localMiss?.length ? localMiss : remote.missIds;
        if (bestScore > 0) {
          localStorage.setItem(BEST_KEY, JSON.stringify({ score: bestScore }));
          setBest({ score: bestScore });
        }
        if (missIds.length) {
          localStorage.setItem(MISS_KEY, JSON.stringify(missIds));
          setMissIds(missIds);
        }
        const shouldSave =
          bestScore > remote.bestScore || (Boolean(localMiss?.length) && remote.missIds.length === 0);
        if (shouldSave) void saveProgress({ data: { bestScore, missIds } });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    reloadPool();
    // Reload when the signed-in id changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    if (phase !== "done" || !deck) return;
    if (deck.full && !deck.revise) {
      const ids = deck.questions
        .filter((question, index) => picks[index] !== question.answer)
        .map((question) => question.id);
      localStorage.setItem(MISS_KEY, JSON.stringify(ids));
      setMissIds(ids);
      if (user) void saveProgress({ data: { bestScore: loadBest()?.score ?? 0, missIds: ids } });
    }
    if (!deck.counts) return;
    const score = tally(deck.questions, picks, elapsed, deck.limitSec);
    const correct = deck.questions.filter((question, i) => picks[i] === question.answer).length;
    if (user) void logPlay({ data: { score, correct, total: deck.questions.length } });
    setBest((prev) => {
      if (prev && prev.score >= score) return prev;
      const next = { score };
      localStorage.setItem(BEST_KEY, JSON.stringify(next));
      if (user) void saveProgress({ data: { bestScore: score, missIds: loadMisses() ?? [] } });
      return next;
    });
  }, [phase, deck, picks, elapsed, user]);

  function begin(nextDeck: Deck) {
    const questions = shuffleChoices(nextDeck.questions);
    setDeck({ ...nextDeck, questions });
    setPicks(Array.from({ length: questions.length }, () => null));
    setElapsed(Array.from({ length: questions.length }, () => 0));
    setLeftMs(nextDeck.limitSec == null ? null : nextDeck.limitSec * 1000);
    setIndex(0);
    setPhase("play");
  }

  function stamp(pick: string) {
    const ms = Date.now() - startedAt.current;
    const capped = deck?.limitSec == null ? ms : Math.min(ms, deck.limitSec * 1000);
    setPicks((prev) => {
      if (prev[index]) return prev;
      const next = prev.slice();
      next[index] = pick;
      return next;
    });
    setElapsed((prev) => {
      if (picks[index]) return prev;
      const next = prev.slice();
      next[index] = capped;
      return next;
    });
  }

  function choose(key: string) {
    if (picks[index]) return;
    const question = deck?.questions[index];
    if (question) playMark(key === question.answer && key !== TIMEOUT);
    stamp(key);
  }

  function advance() {
    if (!deck) return;
    if (!picks[index]) return;
    if (index + 1 >= deck.questions.length) {
      setPhase("done");
      return;
    }
    setIndex(index + 1);
  }

  useEffect(() => {
    if (phase !== "play" || !deck) return;
    startedAt.current = Date.now();
    if (deck.limitSec == null) {
      setLeftMs(null);
      return;
    }
    const span = deck.limitSec * 1000;
    setLeftMs(span);
    const id = window.setInterval(() => {
      if (picksRef.current[index]) {
        window.clearInterval(id);
        return;
      }
      const left = span - (Date.now() - startedAt.current);
      if (left <= 0) {
        setLeftMs(0);
        playMark(false);
        setPicks((prev) => {
          if (prev[index]) return prev;
          const next = prev.slice();
          next[index] = TIMEOUT;
          return next;
        });
        setElapsed((prev) => {
          const next = prev.slice();
          if (!next[index]) next[index] = span;
          return next;
        });
        window.clearInterval(id);
        return;
      }
      setLeftMs(left);
    }, 100);
    return () => window.clearInterval(id);
  }, [phase, index, deck]);

  useEffect(() => {
    if (phase !== "play" || !deck) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.tagName === "INPUT") return;
      const question = deck.questions[index];
      if (!question) return;
      if (event.key === "Enter") {
        if (picks[index]) advance();
        return;
      }
      if (picks[index]) return;
      if ((question.ask ?? "choice") === "type") return;
      const letter = event.key.toUpperCase();
      if (question.choices.some((choice) => choice.key === letter)) choose(letter);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    listSeedEdits()
      .then(setEdits)
      .catch(() => {});
    listReports()
      .then(setReports)
      .catch(() => {});
  }, [pool]);

  const seeds = useMemo(() => withSeeds(edits), [edits]);
  const merged = useMemo(() => [...seeds, ...pool.map(toPlayable)], [seeds, pool]);
  const songs = useMemo(() => songList(merged), [merged]);
  const reviseList =
    missIds === null ? merged : merged.filter((question) => missIds.includes(question.id));

  function run(label: string, questions: Question[], full: boolean, revise: boolean) {
    const taken = sliceAmount(questions, amount, customN);
    begin({
      label,
      questions: taken,
      full,
      revise,
      romaji,
      limitSec,
      counts: full && !revise && !romaji && amount === "100",
    });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col px-5 py-8 sm:py-12">
      {banned ? <p className="mb-4 border border-hard px-3 py-3 text-sm text-hard">{t("banned")}</p> : null}
      {phase === "home" ? (
        <Home
          best={best}
          songs={songs}
          pool={pool}
          onReload={reloadPool}
          limitSec={limitSec}
          romaji={romaji}
          onLimit={setLimitSec}
          onRomaji={setRomaji}
          reviseCount={missIds === null ? null : reviseList.length}
          onOrder={() => play(() => run(t("labelOrder"), merged, true, false))}
          onShuffle={() => play(() => run(t("labelShuffle"), shuffle(merged), true, false))}
          onSong={(name) =>
            play(() =>
              run(
                name,
                merged.filter((question) => question.source === name),
                false,
                false,
              ),
            )
          }
          onRevise={() => {
            if (reviseList.length === 0) return;
            play(() => run(missIds === null ? t("labelReviseAll") : t("labelReviseMiss"), reviseList, false, true));
          }}
          onRank={(rank) => {
            const questions = merged.filter((question) => question.rank === rank);
            if (questions.length === 0) return;
            play(() => run(t("labelRank", { rank: t(rank) }), questions, false, false));
          }}
          rankCounts={{
            easy: merged.filter((question) => question.rank === "easy").length,
            normal: merged.filter((question) => question.rank === "normal").length,
            hard: merged.filter((question) => question.rank === "hard").length,
            nightmare: merged.filter((question) => question.rank === "nightmare").length,
          }}
          owner={owner}
          tab={tab}
          onTab={setTab}
          amount={amount}
          customN={customN}
          onAmount={setAmount}
          onCustomN={setCustomN}
          reports={reports}
          seeds={seeds}
          onReports={() => {
            listReports().then(setReports).catch(() => {});
            listSeedEdits().then(setEdits).catch(() => {});
            reloadPool();
          }}
        />
      ) : null}

      {phase === "play" && deck ? (
        <Play
          deck={deck}
          index={index}
          picks={picks}
          elapsed={elapsed}
          leftMs={leftMs}
          onChoose={choose}
          onAdvance={advance}
          onQuit={() => setPhase("home")}
        />
      ) : null}

      {phase === "done" && deck ? (
        <Results
          deck={deck}
          picks={picks}
          elapsed={elapsed}
          best={best}
          onAgain={() => begin(deck)}
          onHome={() => setPhase("home")}
        />
      ) : null}
      <AccountGate open={gate && !user} onClose={() => setGate(false)} />
    </main>
  );
}

function Home({
  best,
  songs,
  pool,
  onReload,
  limitSec,
  romaji,
  onLimit,
  onRomaji,
  reviseCount,
  onOrder,
  onShuffle,
  onSong,
  onRevise,
  onRank,
  rankCounts,
  owner,
  tab,
  onTab,
  amount,
  customN,
  onAmount,
  onCustomN,
  reports,
  seeds,
  onReports,
}: {
  best: Best | null;
  songs: { name: string; count: number }[];
  pool: PoolQuestion[];
  onReload: () => void;
  limitSec: number | null;
  romaji: boolean;
  onLimit: (sec: number | null) => void;
  onRomaji: (on: boolean) => void;
  reviseCount: number | null;
  onOrder: () => void;
  onShuffle: () => void;
  onSong: (name: string) => void;
  onRevise: () => void;
  onRank: (rank: Rank) => void;
  rankCounts: Record<Rank, number>;
  owner: boolean;
  tab: Tab;
  onTab: (tab: Tab) => void;
  amount: Amount;
  customN: number;
  onAmount: (amount: Amount) => void;
  onCustomN: (n: number) => void;
  reports: ReportRow[];
  seeds: Question[];
  onReports: () => void;
}) {
  const { t } = useI18n();
  const [songsOpen, setSongsOpen] = useState(false);
  const reviseLabel =
    reviseCount === null ? t("reviseAll") : reviseCount === 0 ? t("reviseNone") : t("reviseN", { n: reviseCount });
  const amounts: { key: Amount; label: string }[] = [
    { key: "25", label: "25%" },
    { key: "50", label: "50%" },
    { key: "75", label: "75%" },
    { key: "100", label: t("amountAll") },
    { key: "custom", label: t("amountCustom") },
  ];
  return (
    <div className="rise flex flex-1 flex-col">
      <div className="flex items-start justify-between gap-3">
        <p className="font-display text-xs tracking-widest text-accent">{t("kicker")}</p>
        <div className="flex items-center gap-2">
          <LangSwitch />
          <AuthSlot />
        </div>
      </div>
      <nav className="mt-4 grid grid-cols-4 gap-2">
        {(
          [
            ["play", t("tabPlay")],
            ["words", t("tabWords")],
            ["rank", t("tabRank")],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => onTab(key)}
            className={`h-11 border font-display text-xs tracking-widest ${
              tab === key ? "border-accent bg-accent text-ink" : "border-line text-fg"
            }`}
          >
            {label}
          </button>
        ))}
        <Link
          to="/keep"
          className="grid h-11 place-items-center border border-line font-display text-xs tracking-widest text-accent"
        >
          {t("tabKeep")}
        </Link>
      </nav>
      <h1 className="mt-4 text-5xl leading-tight font-bold text-fg">読み当て</h1>
      <p className="mt-4 max-w-md text-pretty text-muted">{t("blurb", { n: seeds.length + pool.length })}</p>
      <HomeBgm active={tab === "play"} />

      {tab === "play" ? (
        <>
          {reports.length > 0 ? (
            <section className="mt-4 border border-mid bg-surface p-3">
              <p className="font-display text-xs tracking-widest text-mid">{t("report")}</p>
              <ul className="mt-2 flex flex-col gap-3">
                {reports.map((report) => (
                  <li key={report.id} className="border border-line px-3 py-2 text-sm">
                    <p className="text-fg">
                      {report.word} · {report.source}
                    </p>
                    <p className="text-muted">{report.message}</p>
                    <p className="mt-1 text-accent">
                      {report.suggestion ? `${t("suggestion")}: ${report.suggestion}` : t("noSuggest")}
                    </p>
                    <div className="mt-2 flex gap-3">
                      <button
                        type="button"
                        className="font-display text-xs tracking-widest text-accent"
                        onClick={() => {
                          void resolveReport({ data: { id: report.id, apply: true } }).then(onReports);
                        }}
                      >
                        {t("applyFix")}
                      </button>
                      <button
                        type="button"
                        className="font-display text-xs tracking-widest text-muted"
                        onClick={() => {
                          void resolveReport({ data: { id: report.id, apply: false } }).then(onReports);
                        }}
                      >
                        {t("dismiss")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <p className="mt-6 font-display text-xs tracking-widest text-muted">{t("time")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {LIMITS.map((limit) => {
              const on = limit.sec === limitSec;
              return (
                <button
                  key={limit.key}
                  type="button"
                  onClick={() => onLimit(limit.sec)}
                  className={`h-10 border px-3 font-display text-xs tracking-widest ${
                    on ? "border-accent bg-accent text-ink" : "border-line text-fg"
                  }`}
                >
                  {t(limit.key)}
                </button>
              );
            })}
          </div>
          <p className="mt-4 font-display text-xs tracking-widest text-muted">{t("amount")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {amounts.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onAmount(item.key)}
                className={`h-10 border px-3 font-display text-xs tracking-widest ${
                  amount === item.key ? "border-accent bg-accent text-ink" : "border-line text-fg"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {amount === "custom" ? (
            <label className="mt-2 flex items-center gap-2 text-sm text-muted">
              <input
                type="number"
                min={1}
                max={999}
                value={customN}
                onChange={(event) => onCustomN(Number(event.target.value))}
                className="h-10 w-24 border border-line bg-bg px-3 text-fg"
              />
            </label>
          ) : null}
          <button
            type="button"
            onClick={() => onRomaji(!romaji)}
            className={`mt-3 h-10 border px-3 text-left font-display text-xs tracking-widest ${
              romaji ? "border-mid bg-mid text-ink" : "border-line text-fg"
            }`}
          >
            {romaji ? t("romajiOn") : t("romajiOff")}
          </button>
          <div className="mt-4 grid gap-3">
            <button
              type="button"
              onClick={onOrder}
              className="h-12 border border-accent bg-accent font-display text-sm tracking-widest text-ink"
            >
              {t("startOrder")}
            </button>
            <button
              type="button"
              onClick={onShuffle}
              className="inline-flex h-12 items-center justify-center gap-2 border border-accent font-display text-sm tracking-widest text-accent"
            >
              <Shuffle className="size-4" aria-hidden="true" />
              {t("shuffleAll")}
            </button>
            <button
              type="button"
              onClick={onRevise}
              disabled={reviseCount === 0}
              className="h-12 border border-line font-display text-sm tracking-widest text-fg disabled:text-muted"
            >
              {reviseLabel}
            </button>
          </div>
          {best ? (
            <p className="mt-4 font-display text-sm tracking-widest text-muted">
              {t("best")} <span className="tabular-nums text-accent">{best.score}</span>
            </p>
          ) : null}
          <section className="mt-8">
            <h2 className="font-display text-xs tracking-widest text-muted">{t("oneRank")}</h2>
            <p className="mt-1 text-sm text-muted">{t("oneRankNote")}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(Object.keys(RANKS) as Rank[]).map((rank) => (
                <button
                  key={rank}
                  type="button"
                  disabled={rankCounts[rank] === 0}
                  onClick={() => onRank(rank)}
                  className={`flex min-h-12 items-center justify-between border bg-surface px-3 text-left font-display text-xs tracking-widest disabled:opacity-40 ${RANK_BORDER[rank]} ${RANK_TEXT[rank]}`}
                >
                  <span>{t(rank)}</span>
                  <span className="tabular-nums">{rankCounts[rank]}</span>
                </button>
              ))}
            </div>
          </section>
        </>
      ) : null}

      {tab === "words" ? (
        <>
          <section className="mt-6">
            <button
              type="button"
              onClick={() => setSongsOpen((open) => !open)}
              className="font-display text-xs tracking-widest text-accent"
            >
              {songsOpen ? t("songsHide") : t("songsShow")} · {songs.length}
            </button>
            {songsOpen ? (
              <ul className="mt-3 grid gap-2">
                {songs.map((song) => (
                  <li key={song.name}>
                    <button
                      type="button"
                      onClick={() => onSong(song.name)}
                      className="flex min-h-14 w-full items-center justify-between gap-4 border border-line bg-surface px-4 py-3 text-left"
                    >
                      <span className="text-base text-fg">{song.name}</span>
                      <span className="shrink-0 font-display text-xs tracking-widest text-muted">
                        {song.count} {song.count === 1 ? t("word") : t("words")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted">{t("songsNote")}</p>
            )}
          </section>
          <PoolDesk pool={pool} seeds={seeds} owner={owner} onChange={onReload} />
        </>
      ) : null}

      {tab === "rank" ? <RankBoard /> : null}
    </div>
  );
}

function AuthSlot() {
  const { t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <div className="h-8 w-8 bg-raised" />;
  if (user) return <UserButton />;
  return (
    <Link to="/login" className="font-display text-xs tracking-widest text-accent">
      {t("signIn")}
    </Link>
  );
}

function Play({
  deck,
  index,
  picks,
  elapsed,
  leftMs,
  onChoose,
  onAdvance,
  onQuit,
}: {
  deck: Deck;
  index: number;
  picks: (string | null)[];
  elapsed: number[];
  leftMs: number | null;
  onChoose: (key: string) => void;
  onAdvance: () => void;
  onQuit: () => void;
}) {
  const { t } = useI18n();
  const question = deck.questions[index];
  const ask = question.ask ?? "choice";
  const picked = picks[index];
  const correct = picked === question.answer;
  const level = suggestRank(question.word);
  const video = clipFor(question.source);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    setTyped("");
    setReporting(false);
  }, [question.id]);
  const answered = picks.filter(Boolean).length;
  const score = tally(deck.questions, picks, elapsed, deck.limitSec);
  const used =
    deck.limitSec == null ? 0 : deck.limitSec * 1000 - (leftMs ?? deck.limitSec * 1000);
  const worth = picked
    ? earnedPoints(question, picked, elapsed[index] ?? 0, deck.limitSec)
    : Math.round(RANKS[question.rank].points * speedRate(used, deck.limitSec));
  const answer = question.choices.find((choice) => choice.key === question.answer);
  const clock =
    deck.limitSec == null ? t("noLimitClock") : `${Math.ceil(Math.max(0, leftMs ?? 0) / 1000)}s`;

  return (
    <div className="flex flex-1 flex-col">
      <header className="mb-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-xl font-bold text-fg">読み当て</p>
          <p className="text-sm text-muted">{deck.label}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-xs tracking-widest text-muted">{t("score")}</p>
          <p className="font-display text-2xl tabular-nums text-accent">{score}</p>
          <p className={`font-display text-sm tabular-nums ${leftMs === 0 ? "text-hard" : "text-fg"}`}>
            {clock}
          </p>
          <p className="tabular-nums text-sm text-muted">
            {index + 1} / {deck.questions.length}
          </p>
        </div>
      </header>
      <div className="mb-5 h-1 overflow-hidden bg-line" aria-hidden="true">
        <div
          className="h-full bg-accent"
          style={{ width: `${(answered / deck.questions.length) * 100}%` }}
        />
      </div>

      <article
        key={question.id}
        className={`rise relative border bg-surface px-5 py-8 rounded-card sm:px-8 ${RANK_BORDER[question.rank]}`}
      >
        <p className={`font-display text-xs tracking-widest ${RANK_TEXT[question.rank]}`}>
          {level ? `N${level.n}` : t(question.rank)}
          <span className="ml-2 tabular-nums">+{worth}</span>
        </p>
        <p className="mt-4 text-sm text-muted">{t("from")}</p>
        <p className="mt-1 text-base text-fg">{question.source}</p>
        {video ? (
          <a
            className="mt-1 inline-block text-sm text-accent"
            href={`https://www.youtube.com/watch?v=${video.id}`}
            target="_blank"
            rel="noreferrer"
          >
            {t("ytLink")}
          </a>
        ) : null}
        <ClipPlayer source={question.source} clip={question.clip} />
        <h2 className="mt-6 text-center text-5xl leading-tight font-bold text-fg sm:text-6xl">
          {ask === "reverse" ? question.prompt || answer?.reading : question.word}
        </h2>
        <p className={`mt-4 text-center font-display text-sm tracking-widest ${RANK_TEXT[question.rank]}`}>
          {picked ? (correct ? t("clearPts", { n: worth }) : t("miss0")) : t("worthIf", { n: worth })}
        </p>
      </article>

      {ask === "type" ? (
        <form
          className="mt-4 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (picked) return;
            const target = question.prompt || question.choices[0]?.reading || "";
            const fold = (value: string) =>
              value
                .trim()
                .toLowerCase()
                .replace(/\s+/g, "")
                .replace(/[\u30a1-\u30f6]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));
            onChoose(fold(typed) === fold(target) ? question.answer : "WRONG");
          }}
        >
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            disabled={Boolean(picked)}
            placeholder={t("typeReading")}
            className="h-12 min-w-0 flex-1 border border-line bg-bg px-3 text-lg text-fg"
          />
          <button
            type="submit"
            disabled={Boolean(picked) || typed.trim().length === 0}
            className="h-12 border border-accent px-4 font-display text-xs tracking-widest text-accent disabled:text-muted"
          >
            {t("check")}
          </button>
        </form>
      ) : (
        <div className="mt-4 grid gap-2" role="listbox" aria-label="Readings">
          {question.choices.map((choice) => {
            const isPick = picked === choice.key;
            const isAnswer = question.answer === choice.key;
            let tone = "border-line bg-surface text-fg";
            if (picked && isAnswer) tone = "border-accent bg-accent text-ink";
            else if (picked && isPick) tone = "border-muted bg-raised text-muted";
            return (
              <button
                key={choice.key}
                type="button"
                role="option"
                aria-selected={isPick}
                disabled={Boolean(picked)}
                onClick={() => onChoose(choice.key)}
                className={`flex min-h-12 items-center gap-3 border px-4 py-3 text-left text-lg ${tone}`}
              >
                <span className="w-6 shrink-0 font-display text-sm">{choice.key}</span>
                <span className="min-w-0">
                  <span className="block">{choice.reading}</span>
                  {deck.romaji ? (
                    <span className="block text-sm opacity-70">{toRomaji(choice.reading)}</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        className="mt-3 font-display text-xs tracking-widest text-muted"
        onClick={() => setReporting((open) => !open)}
      >
        {t("report")}
      </button>
      {reporting ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void reportQuestion({
              data: { questionId: question.id, word: question.word, source: question.source, message: note },
            }).then(() => {
              setNote("");
              setReporting(false);
            });
          }}
        >
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("reportHint")}
            className="h-12 min-w-0 flex-1 border border-line bg-bg px-3 text-fg"
          />
          <button type="submit" className="h-12 border border-mid px-3 font-display text-xs tracking-widest text-mid">
            {t("reportSend")}
          </button>
        </form>
      ) : null}

      <p className="mt-4 min-h-12 text-sm" aria-live="polite">
        {picked === TIMEOUT ? (
          <span className="text-fg">
            {t("timeUp", { key: answer?.key ?? "", reading: answer?.reading ?? "" })}
          </span>
        ) : null}
        {picked && picked !== TIMEOUT && correct ? (
          <span className="text-accent">{t("locked", { n: worth })}</span>
        ) : null}
        {picked && picked !== TIMEOUT && !correct ? (
          <span className="text-fg">
            {t("answerIs", { key: answer?.key ?? "", reading: answer?.reading ?? "" })}
          </span>
        ) : null}
        {!picked ? <span className="text-muted">{t("keysHint")}</span> : null}
      </p>

      <div className="mt-auto grid grid-cols-[auto_1fr] gap-3 pt-4">
        <button type="button" onClick={onQuit} className="h-12 px-4 font-display text-xs tracking-widest text-muted">
          {t("setlist")}
        </button>
        <button
          type="button"
          onClick={onAdvance}
          disabled={!picked}
          className="h-12 border border-accent bg-accent font-display text-sm tracking-widest text-ink disabled:border-line disabled:bg-raised disabled:text-muted"
        >
          {index + 1 >= deck.questions.length ? t("results") : t("next")}
        </button>
      </div>
    </div>
  );
}

function Results({
  deck,
  picks,
  elapsed,
  best,
  onAgain,
  onHome,
}: {
  deck: Deck;
  picks: (string | null)[];
  elapsed: number[];
  best: Best | null;
  onAgain: () => void;
  onHome: () => void;
}) {
  const { t } = useI18n();
  const correct = countCorrect(deck.questions, picks);
  const score = tally(deck.questions, picks, elapsed, deck.limitSec);
  const cap = capScore(deck.questions, deck.limitSec);
  const missed = deck.questions.flatMap((question, index) => {
    const pick = picks[index];
    if (pick === question.answer) return [];
    const chosen = question.choices.find((choice) => choice.key === pick);
    const answer = question.choices.find((choice) => choice.key === question.answer);
    return [{ question, chosen, answer }];
  });

  return (
    <div className="rise flex flex-1 flex-col">
      <p className="font-display text-xs tracking-widest text-muted">{deck.label}</p>
      <p className="mt-3 font-display text-xs tracking-widest text-accent">{t("score")}</p>
      <h1 className="font-display text-5xl tabular-nums text-fg">
        {score}
        <span className="text-2xl text-muted"> / {cap}</span>
      </h1>
      <p className="mt-2 text-muted">
        {t("clearCount", { correct, total: deck.questions.length })}
        {missed.length === 0 ? ` ${t("clean")}` : ` ${t("missedN", { n: missed.length })}`}
      </p>
      {deck.counts && best ? (
        <p className="mt-1 font-display text-sm tracking-widest text-muted">
          {t("best")} <span className="tabular-nums text-accent">{best.score}</span>
        </p>
      ) : null}
      {!deck.counts ? <p className="mt-1 text-sm text-muted">{t("practice")}</p> : null}

      {deck.counts ? <RankBoard score={score} correct={correct} total={deck.questions.length} /> : null}

      {missed.length > 0 ? (
        <ul className="mt-8 flex flex-col gap-3">
          {missed.map(({ question, chosen, answer }) => (
            <li
              key={question.id}
              className={`rounded-card border bg-surface px-4 py-3 ${RANK_BORDER[question.rank]}`}
            >
              <p className={`font-display text-xs tracking-widest ${RANK_TEXT[question.rank]}`}>
                {t(question.rank)} · {t("missedPoints", { n: RANKS[question.rank].points })}
              </p>
              <p className="mt-1 text-2xl font-bold text-fg">{question.word}</p>
              <p className="mt-1 text-sm text-muted">
                {t("from")} {question.source}
              </p>
              <p className="mt-2 text-sm text-fg">
                {chosen
                  ? t("youPicked", { pick: `${chosen.key} ${chosen.reading}` })
                  : t("youPickedNothing")}
              </p>
              <p className="text-sm text-accent">
                {t("answerLine", { key: answer?.key ?? "", reading: answer?.reading ?? "" })}
              </p>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-8 grid gap-3">
        <button
          type="button"
          onClick={onAgain}
          className="inline-flex h-12 items-center justify-center gap-2 border border-accent bg-accent font-display text-sm tracking-widest text-ink"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          {t("again")}
        </button>
        <button
          type="button"
          onClick={onHome}
          className="h-12 border border-accent font-display text-sm tracking-widest text-accent"
        >
          {t("back")}
        </button>
      </div>
    </div>
  );
}
