import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Ask, Rank } from "@/data/questions";

const RANK_SET = new Set<Rank>(["easy", "normal", "hard", "nightmare"]);
const KEYS = ["A", "B", "C", "D", "E", "F"];

export type PoolQuestion = {
  id: number;
  word: string;
  source: string;
  rank: Rank;
  answer: string;
  choices: string[];
  ask: Ask;
  prompt: string;
  clip: { id: string; start: number; end: number; title: string } | null;
};

export type RankRow = {
  displayName: string;
  score: number;
  correct: number;
  total: number;
};

export type Standing = {
  rank: number;
  inTop: boolean;
  savedName: string;
  savedScore: number;
};

type Draft = {
  id?: number;
  word: string;
  source: string;
  rank: Rank;
  answer: string;
  choices: string[];
  ask: Ask;
  prompt: string;
};

function asChoices(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (typeof value === "string") {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) return parsed.map((item) => String(item));
  }
  return [];
}

function draftFrom(input: unknown): Draft {
  if (!input || typeof input !== "object") throw new Error("Bad question");
  const raw = input as Record<string, unknown>;
  const word = String(raw.word ?? "").trim();
  const source = String(raw.source ?? "").trim();
  const rank = String(raw.rank ?? "") as Rank;
  const answer = String(raw.answer ?? "").trim();
  const ask: Ask = raw.ask === "type" || raw.ask === "reverse" ? raw.ask : "choice";
  const prompt = String(raw.prompt ?? "").trim();
  const choices = Array.isArray(raw.choices)
    ? raw.choices.map((choice) => String(choice).trim()).filter(Boolean)
    : [];
  const id = raw.id == null ? undefined : Number(raw.id);
  if (word.length < 1 || word.length > 32) throw new Error("Add a word");
  if (source.length < 1 || source.length > 80) throw new Error("Add where it is from");
  if (!RANK_SET.has(rank)) throw new Error("Pick a rank");
  if (ask === "type") {
    const reading = (prompt || answer).trim();
    if (reading.length < 1 || reading.length > 40) throw new Error("Type the correct reading");
    return { id, word, source, rank, answer: "A", choices: [reading], ask, prompt: reading };
  }
  if (choices.length < 2 || choices.length > 6) throw new Error("Need 2 to 6 choices");
  if (choices.some((choice) => choice.length > 40)) throw new Error("A choice is too long");
  const folded = choices.map((choice) => choice.toLocaleLowerCase());
  if (new Set(folded).size !== folded.length) throw new Error("Two choices are the same");
  const letter = answer.toUpperCase();
  if (!choices.some((_, index) => KEYS[index] === letter)) throw new Error("Mark the right choice");
  if (!choices[KEYS.indexOf(letter)]) throw new Error("The marked answer is empty");
  if (ask === "reverse" && (prompt.length < 1 || prompt.length > 40)) throw new Error("Add the reading players will see");
  if (id != null && !Number.isInteger(id)) throw new Error("Bad question");
  return { id, word, source, rank, answer: letter, choices, ask, prompt };
}

function rowToQuestion(row: {
  id: number;
  word: string;
  source: string;
  rank: string;
  answer: string;
  choices: unknown;
  ask: string | null;
  prompt: string | null;
  clip_id: string | null;
  clip_start: number | null;
  clip_end: number | null;
  clip_title: string | null;
}): PoolQuestion {
  const clip =
    row.clip_id && row.clip_start != null && row.clip_end != null
      ? {
          id: row.clip_id,
          start: Number(row.clip_start),
          end: Number(row.clip_end),
          title: row.clip_title || row.source,
        }
      : null;
  return {
    id: Number(row.id),
    word: row.word,
    source: row.source,
    rank: row.rank as Rank,
    answer: row.answer,
    choices: asChoices(row.choices),
    ask: row.ask === "type" || row.ask === "reverse" ? row.ask : "choice",
    prompt: row.prompt ?? "",
    clip,
  };
}

export const listPool = createServerFn({ method: "GET" }).handler(async () => {
    try {
      const { rememberLiveWords } = await import("./admin.server");
      await rememberLiveWords();
    } catch {
      /* the secret copy must not block the public list */
    }
    const sql = await getSql();
    const rows = await sql<{
      id: number;
      word: string;
      source: string;
      rank: string;
      answer: string;
      choices: unknown;
      clip_id: string | null;
      clip_start: number | null;
      clip_end: number | null;
      clip_title: string | null;
      ask: string | null;
      prompt: string | null;
    }>`select id, word, source, rank, answer, choices, clip_id, clip_start, clip_end, clip_title, ask, prompt from custom_questions order by id`;
    return rows.map(rowToQuestion);
  });

export const savePoolQuestion = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => draftFrom(input))
  .handler(async ({ data, context }) => {
    const { assertNotBanned, note, rememberLiveWords } = await import("./admin.server");
    await assertNotBanned(context.userId);
    const sql = await getSql();
    await rememberLiveWords();
    const packed = JSON.stringify(data.choices);
    const { findSongClip } = await import("@/lib/song-lookup");
    const clip = await findSongClip(data.word, data.source);
    if (data.id != null) {
      const updated = await sql<{ id: number }>`
        update custom_questions
        set word = ${data.word},
            source = ${data.source},
            rank = ${data.rank},
            answer = ${data.answer},
            choices = ${packed},
            ask = ${data.ask},
            prompt = ${data.prompt},
            clip_id = ${clip?.id ?? null},
            clip_start = ${clip?.start ?? null},
            clip_end = ${clip?.end ?? null},
            clip_title = ${clip?.title ?? null},
            updated_at = now()
        where id = ${data.id}
        returning id
      `;
      if (!updated.length) throw new Error("That word is gone");
      await rememberLiveWords();
      await note(context.userId, "word.edit", `${data.word} · ${data.source}`);
      return updated[0].id;
    }
    const inserted = await sql<{ id: number }>`
      insert into custom_questions (
        word, source, rank, answer, choices, created_by, clip_id, clip_start, clip_end, clip_title, ask, prompt
      )
      values (
        ${data.word},
        ${data.source},
        ${data.rank},
        ${data.answer},
        ${packed},
        ${context.userId},
        ${clip?.id ?? null},
        ${clip?.start ?? null},
        ${clip?.end ?? null},
        ${clip?.title ?? null},
        ${data.ask},
        ${data.prompt}
      )
      returning id
    `;
    await rememberLiveWords();
    await note(context.userId, "word.add", `${data.word} · ${data.source}`);
    return inserted[0].id;
  });

export const deletePoolQuestion = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => {
    if (!Number.isInteger(id)) throw new Error("Bad question");
    return id;
  })
  .handler(async ({ data: id, context }) => {
    const { assertNotBanned, note, rememberLiveWords } = await import("./admin.server");
    await assertNotBanned(context.userId);
    const sql = await getSql();
    const existing = await sql<{ word: string; source: string }>`
      select word, source from custom_questions where id = ${id}
    `;
    await rememberLiveWords();
    await sql`delete from custom_questions where id = ${id}`;
    await note(context.userId, "word.delete", `${existing[0]?.word ?? ""} · ${existing[0]?.source ?? ""}`);
  });

export const listRanks = createServerFn({ method: "GET" }).handler(async () => {
    const sql = await getSql();
    const rows = await sql<{
      display_name: string;
      score: number;
      correct: number;
      total: number;
    }>`
      select display_name, score, correct, total
      from rankings
      order by score desc, updated_at asc
      limit 100
    `;
    return rows.map((row) => ({
      displayName: row.display_name,
      score: Number(row.score),
      correct: Number(row.correct),
      total: Number(row.total),
    })) satisfies RankRow[];
  });

export const previewStanding = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((score: number) => {
    if (!Number.isInteger(score) || score < 0 || score > 1_000_000) throw new Error("Bad score");
    return score;
  })
  .handler(async ({ data: score, context }) => {
    const sql = await getSql();
    const mine = await sql<{ display_name: string; score: number }>`
      select display_name, score from rankings where user_id = ${context.userId}
    `;
    const savedScore = mine[0] ? Number(mine[0].score) : 0;
    const best = Math.max(savedScore, score);
    const better = await sql<{ n: number }>`
      select count(*) as n from rankings
      where score > ${best} and user_id <> ${context.userId}
    `;
    const rank = Number(better[0]?.n ?? 0) + 1;
    return {
      rank,
      inTop: best > 0 && rank <= 100,
      savedName: mine[0]?.display_name ?? "",
      savedScore,
    } satisfies Standing;
  });

export const saveRank = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; score: number; correct: number; total: number }) => {
    const name = input.name.trim().slice(0, 20);
    if (name.length < 1) throw new Error("Pick a name");
    if (!Number.isInteger(input.score) || input.score < 1) throw new Error("No score to save");
    if (!Number.isInteger(input.correct) || !Number.isInteger(input.total)) throw new Error("Bad run");
    return { name, score: input.score, correct: input.correct, total: input.total };
  })
  .handler(async ({ data, context }) => {
    const { assertNotBanned, note } = await import("./admin.server");
    await assertNotBanned(context.userId);
    const sql = await getSql();
    await sql`
      insert into rankings (user_id, display_name, score, correct, total)
      values (${context.userId}, ${data.name}, ${data.score}, ${data.correct}, ${data.total})
      on conflict (user_id) do update set
        display_name = excluded.display_name,
        score = greatest(rankings.score, excluded.score),
        correct = case when excluded.score >= rankings.score then excluded.correct else rankings.correct end,
        total = case when excluded.score >= rankings.score then excluded.total else rankings.total end,
        updated_at = case when excluded.score >= rankings.score then now() else rankings.updated_at end
    `;
    const better = await sql<{ n: number }>`
      select count(*) as n from rankings
      where score > (select score from rankings where user_id = ${context.userId})
        and user_id <> ${context.userId}
    `;
    await note(context.userId, "rank.save", `${data.name} · ${data.score}`);
    return Number(better[0]?.n ?? 0) + 1;
  });

export const getProgress = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const rows = await sql<{ best_score: number; miss_ids: string }>`
      select best_score, miss_ids from player_progress where user_id = ${context.userId}
    `;
    if (!rows[0]) return { bestScore: 0, missIds: [] as number[] };
    let missIds: number[] = [];
    try {
      const parsed = JSON.parse(rows[0].miss_ids) as unknown;
      if (Array.isArray(parsed)) missIds = parsed.filter((id) => Number.isInteger(id));
    } catch {
      /* ignore */
    }
    return { bestScore: Number(rows[0].best_score) || 0, missIds };
  });

export const saveProgress = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bestScore: number; missIds: number[] }) => {
    if (!Number.isInteger(input.bestScore) || input.bestScore < 0 || input.bestScore > 1_000_000) {
      throw new Error("Bad score");
    }
    const missIds = Array.isArray(input.missIds)
      ? input.missIds.filter((id) => Number.isInteger(id)).slice(0, 500)
      : [];
    return { bestScore: input.bestScore, missIds };
  })
  .handler(async ({ data, context }) => {
    const { assertNotBanned } = await import("./admin.server");
    await assertNotBanned(context.userId);
    const sql = await getSql();
    const packed = JSON.stringify(data.missIds);
    await sql`
      insert into player_progress (user_id, best_score, miss_ids)
      values (${context.userId}, ${data.bestScore}, ${packed})
      on conflict (user_id) do update set
        best_score = greatest(player_progress.best_score, excluded.best_score),
        miss_ids = case
          when excluded.miss_ids <> '[]' then excluded.miss_ids
          else player_progress.miss_ids
        end,
        updated_at = now()
    `;
  });

export type SeedEdit = {
  seedId: number;
  word: string;
  source: string;
  rank: Rank;
  answer: string;
  choices: string[];
  ask: Ask;
  prompt: string;
  deleted: boolean;
};

export type ReportRow = {
  id: number;
  questionId: number;
  word: string;
  source: string;
  message: string;
  suggestion: string;
  status: string;
};

export const listSeedEdits = createServerFn({ method: "GET" }).handler(async () => {
  const sql = await getSql();
  const rows = await sql<{
    seed_id: number;
    word: string;
    source: string;
    rank: string;
    answer: string;
    choices: unknown;
    ask: string;
    prompt: string;
    deleted: boolean | string;
  }>`select seed_id, word, source, rank, answer, choices, ask, prompt, deleted from seed_edits`;
  return rows.map((row) => ({
    seedId: Number(row.seed_id),
    word: row.word,
    source: row.source,
    rank: row.rank as Rank,
    answer: row.answer,
    choices: asChoices(row.choices),
    ask: row.ask === "type" || row.ask === "reverse" ? row.ask : "choice",
    prompt: row.prompt ?? "",
    deleted: row.deleted === true || row.deleted === "t" || row.deleted === "true",
  })) satisfies SeedEdit[];
});

export const saveSeed = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const draft = draftFrom(input);
    const seedId = Number((input as { seedId?: number }).seedId);
    if (!Number.isInteger(seedId) || seedId < 1 || seedId > 24) throw new Error("Bad question");
    return { ...draft, seedId };
  })
  .handler(async ({ data, context }) => {
    const { assertAdmin, assertNotBanned } = await import("./admin.server");
    await assertNotBanned(context.userId);
    await assertAdmin(context.userId);
    const sql = await getSql();
    const packed = JSON.stringify(data.choices);
    await sql`
      insert into seed_edits (seed_id, word, source, rank, answer, choices, ask, prompt, deleted)
      values (
        ${data.seedId}, ${data.word}, ${data.source}, ${data.rank}, ${data.answer},
        ${packed}, ${data.ask}, ${data.prompt}, false
      )
      on conflict (seed_id) do update set
        word = excluded.word,
        source = excluded.source,
        rank = excluded.rank,
        answer = excluded.answer,
        choices = excluded.choices,
        ask = excluded.ask,
        prompt = excluded.prompt,
        deleted = false,
        updated_at = now()
    `;
  });

export const hideSeed = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((seedId: number) => {
    if (!Number.isInteger(seedId) || seedId < 1 || seedId > 24) throw new Error("Bad question");
    return seedId;
  })
  .handler(async ({ data: seedId, context }) => {
    const { assertAdmin, assertNotBanned } = await import("./admin.server");
    await assertNotBanned(context.userId);
    await assertAdmin(context.userId);
    const sql = await getSql();
    await sql`
      insert into seed_edits (seed_id, word, source, rank, answer, choices, deleted)
      values (${seedId}, '', '', 'easy', 'A', '[]', true)
      on conflict (seed_id) do update set deleted = true, updated_at = now()
    `;
  });

async function dictionaryReading(word: string) {
  try {
    const res = await fetch(`https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return "";
    const body = (await res.json()) as {
      data?: { japanese?: { word?: string; reading?: string }[] }[];
    };
    for (const entry of body.data ?? []) {
      for (const row of entry.japanese ?? []) {
        if (row.word === word && row.reading) return row.reading;
      }
    }
    return body.data?.[0]?.japanese?.[0]?.reading ?? "";
  } catch {
    return "";
  }
}

export const listReports = createServerFn({ method: "GET" }).handler(async () => {
  const sql = await getSql();
  const rows = await sql<{
    id: number;
    question_id: number;
    word: string;
    source: string;
    message: string;
    suggestion: string;
  }>`
    select id, question_id, word, source, message, suggestion
    from reports
    where status = 'open'
    order by id desc
    limit 30
  `;
  return rows.map((row) => ({
    id: Number(row.id),
    questionId: Number(row.question_id),
    word: row.word,
    source: row.source,
    message: row.message,
    suggestion: row.suggestion,
    status: "open",
  })) satisfies ReportRow[];
});

export const reportQuestion = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { questionId: number; word: string; source: string; message: string }) => {
    if (!Number.isInteger(input.questionId)) throw new Error("Bad question");
    const message = String(input.message ?? "").trim();
    if (message.length < 2 || message.length > 200) throw new Error("Say what is wrong");
    return {
      questionId: input.questionId,
      word: String(input.word ?? "").slice(0, 32),
      source: String(input.source ?? "").slice(0, 80),
      message,
    };
  })
  .handler(async ({ data, context }) => {
    const { assertNotBanned, note } = await import("./admin.server");
    await assertNotBanned(context.userId);
    const suggestion = await dictionaryReading(data.word);
    const sql = await getSql();
    await sql`
      insert into reports (question_id, word, source, message, suggestion, created_by)
      values (${data.questionId}, ${data.word}, ${data.source}, ${data.message}, ${suggestion}, ${context.userId})
    `;
    await note(context.userId, "report", `${data.word} · ${data.message}`);
    return suggestion;
  });

export const resolveReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; apply: boolean }) => {
    if (!Number.isInteger(input.id)) throw new Error("Bad report");
    return { id: input.id, apply: Boolean(input.apply) };
  })
  .handler(async ({ data, context }) => {
    const { assertNotBanned } = await import("./admin.server");
    await assertNotBanned(context.userId);
    const sql = await getSql();
    const rows = await sql<{
      id: number;
      question_id: number;
      suggestion: string;
      status: string;
    }>`select id, question_id, suggestion, status from reports where id = ${data.id}`;
    const report = rows[0];
    if (!report || report.status !== "open") throw new Error("That report is closed");
    if (data.apply && report.suggestion) {
      const qid = Number(report.question_id);
      if (qid >= 10000) {
        const poolId = qid - 10000;
        const current = await sql<{ choices: string; answer: string; ask: string }>`
          select choices, answer, ask from custom_questions where id = ${poolId}
        `;
        if (current[0] && current[0].ask !== "reverse") {
          const choices = asChoices(current[0].choices);
          const index = KEYS.indexOf(current[0].answer);
          if (index >= 0) choices[index] = report.suggestion;
          else choices[0] = report.suggestion;
          await sql`
            update custom_questions
            set choices = ${JSON.stringify(choices)}, prompt = ${report.suggestion}, updated_at = now()
            where id = ${poolId}
          `;
        }
      } else {
        const { QUESTIONS } = await import("@/data/questions");
        const seed = QUESTIONS.find((question) => question.id === qid);
        if (seed) {
          const choices = seed.choices.map((choice) => choice.reading);
          const index = KEYS.indexOf(seed.answer);
          if (index >= 0) choices[index] = report.suggestion;
          await sql`
            insert into seed_edits (seed_id, word, source, rank, answer, choices, ask, prompt, deleted)
            values (
              ${qid}, ${seed.word}, ${seed.source}, ${seed.rank}, ${seed.answer},
              ${JSON.stringify(choices)}, 'choice', ${report.suggestion}, false
            )
            on conflict (seed_id) do update set
              choices = excluded.choices,
              prompt = excluded.prompt,
              deleted = false,
              updated_at = now()
          `;
        }
      }
    }
    await sql`update reports set status = ${data.apply ? "applied" : "dismissed"} where id = ${data.id}`;
  });

