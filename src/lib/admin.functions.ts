import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";

export const myAccess = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { isBanned, assertAdmin } = await import("./admin.server");
    let admin = false;
    try {
      await assertAdmin(context.userId);
      admin = true;
    } catch {
      admin = false;
    }
    return { banned: await isBanned(context.userId), admin };
  });

export const logPlay = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { score: number; correct: number; total: number }) => {
    if (!Number.isInteger(input.score) || !Number.isInteger(input.correct) || !Number.isInteger(input.total)) {
      throw new Error("Bad run");
    }
    return input;
  })
  .handler(async ({ data, context }) => {
    const { assertNotBanned, note } = await import("./admin.server");
    await assertNotBanned(context.userId);
    await note(context.userId, "quiz.finish", `${data.score} · ${data.correct}/${data.total}`);
  });

async function owner(userId: string) {
  const { assertAdmin } = await import("./admin.server");
  await assertAdmin(userId);
}

export const adminGate = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await owner(context.userId);
    return { ok: true as const };
  });

export const adminBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await owner(context.userId);
    const { rememberLiveWords } = await import("./admin.server");
    await rememberLiveWords();
    const sql = await getSql();
    const counts = await sql<{ live: number; saved: number }>`
      select
        (select count(*)::int from custom_questions) as live,
        (select count(*)::int from word_vault) as saved
    `;
    const saved = await sql<{
      word: string;
      source: string;
      rank: string;
      saved_at: string;
    }>`
      select word, source, rank, saved_at from word_vault order by saved_at desc, id desc
    `;
    const accounts = await sql<{
      id: string;
      name: string;
      email: string;
      created_at: string;
      actions: number;
      last_at: string | null;
      banned: boolean | string;
    }>`
      select
        u.id,
        u.name,
        u.email,
        u."createdAt" as created_at,
        (select count(*)::int from activity_log a where a.user_id = u.id) as actions,
        (select max(a.created_at) from activity_log a where a.user_id = u.id) as last_at,
        exists (select 1 from user_bans b where b.user_id = u.id or lower(b.email) = lower(u.email)) as banned
      from "user" u
      order by u."createdAt" desc
    `;
    const activity = await sql<{
      email: string;
      action: string;
      detail: string;
      created_at: string;
    }>`
      select email, action, detail, created_at
      from activity_log
      order by created_at desc
      limit 80
    `;
    return {
      live: Number(counts[0]?.live ?? 0),
      saved: Number(counts[0]?.saved ?? 0),
      savedWords: saved.map((row) => ({
        word: row.word,
        source: row.source,
        rank: row.rank,
        savedAt: String(row.saved_at),
      })),
      accounts: accounts.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        createdAt: String(row.created_at),
        actions: Number(row.actions),
        lastAt: row.last_at ? String(row.last_at) : "",
        banned: row.banned === true || row.banned === "t" || row.banned === "true",
      })),
      activity: activity.map((row) => ({
        email: row.email,
        action: row.action,
        detail: row.detail,
        at: String(row.created_at),
      })),
    };
  });

export const adminRemember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await owner(context.userId);
    const sql = await getSql();
    await sql`
      insert into word_vault (word, source, rank, answer, choices, clip_id, clip_start, clip_end, clip_title)
      select word, source, rank, answer, choices, clip_id, clip_start, clip_end, clip_title
      from custom_questions
      on conflict (word, source) do update set
        rank = excluded.rank,
        answer = excluded.answer,
        choices = excluded.choices,
        clip_id = excluded.clip_id,
        clip_start = excluded.clip_start,
        clip_end = excluded.clip_end,
        clip_title = excluded.clip_title,
        saved_at = now()
    `;
    const { note } = await import("./admin.server");
    await note(context.userId, "vault.remember", "saved the live list into the secret copy");
  });

export const adminRestore = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await owner(context.userId);
    const sql = await getSql();
    const rows = await sql<{
      word: string;
      source: string;
      rank: string;
      answer: string;
      choices: string;
      clip_id: string | null;
      clip_start: number | null;
      clip_end: number | null;
      clip_title: string | null;
    }>`
      select word, source, rank, answer, choices, clip_id, clip_start, clip_end, clip_title
      from word_vault
      order by id
    `;
    await sql`delete from custom_questions`;
    for (const row of rows) {
      await sql`
        insert into custom_questions (
          word, source, rank, answer, choices, created_by, clip_id, clip_start, clip_end, clip_title
        )
        values (
          ${row.word},
          ${row.source},
          ${row.rank},
          ${row.answer},
          ${row.choices},
          ${context.userId},
          ${row.clip_id},
          ${row.clip_start},
          ${row.clip_end},
          ${row.clip_title}
        )
      `;
    }
    const { note } = await import("./admin.server");
    await note(context.userId, "vault.restore", `put ${rows.length} secret words back`);
    return rows.length;
  });

export const adminBan = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string; ban: boolean }) => {
    const userId = String(input.userId ?? "");
    if (!userId || userId.length > 80) throw new Error("Bad account");
    return { userId, ban: Boolean(input.ban) };
  })
  .handler(async ({ data, context }) => {
    await owner(context.userId);
    const { assertCanBan, note } = await import("./admin.server");
    const email = await assertCanBan(context.userId, data.userId);
    const sql = await getSql();
    if (data.ban) {
      await sql`
        insert into user_bans (user_id, email)
        values (${data.userId}, ${email})
        on conflict (user_id) do update set email = excluded.email, banned_at = now()
      `;
    } else {
      await sql`delete from user_bans where user_id = ${data.userId} or lower(email) = lower(${email})`;
    }
    await note(context.userId, data.ban ? "account.ban" : "account.unban", email);
  });
