import { getSql } from "@/lib/db";

const ADMIN_EMAIL = "139love228922@gmail.com";

export async function assertAdmin(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ email: string }>`select email from "user" where id = ${userId}`;
  const email = (rows[0]?.email ?? "").trim().toLowerCase();
  if (email !== ADMIN_EMAIL) throw new Error("Not found");
  return email;
}

export async function isBanned(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ banned: boolean }>`
    select exists (
      select 1 from user_bans b
      join "user" u on u.id = ${userId}
      where b.user_id = u.id or lower(b.email) = lower(u.email)
    ) as banned
  `;
  const value = rows[0]?.banned as boolean | string | undefined;
  return value === true || value === "t" || value === "true";
}

export async function assertCanBan(actorId: string, targetId: string) {
  if (actorId === targetId) throw new Error("You cannot ban your own account");
  const sql = await getSql();
  const who = await sql<{ email: string }>`select email from "user" where id = ${targetId}`;
  const email = (who[0]?.email ?? "").trim().toLowerCase();
  if (email === ADMIN_EMAIL) throw new Error("You cannot ban this account");
  return email;
}

export async function assertNotBanned(userId: string) {
  if (await isBanned(userId)) throw new Error("This account is banned");
}

export async function note(userId: string, action: string, detail: string) {
  try {
    const sql = await getSql();
    const who = await sql<{ email: string }>`select email from "user" where id = ${userId}`;
    await sql`
      insert into activity_log (user_id, email, action, detail)
      values (${userId}, ${who[0]?.email ?? ""}, ${action}, ${detail.slice(0, 200)})
    `;
  } catch {
    /* a missed log must not block the quiz */
  }
}

/** Copy live words into the secret list. Never overwrites a copy already saved. */
export async function rememberLiveWords() {
  const sql = await getSql();
  await sql`
    insert into word_vault (word, source, rank, answer, choices, clip_id, clip_start, clip_end, clip_title)
    select word, source, rank, answer, choices, clip_id, clip_start, clip_end, clip_title
    from custom_questions
    on conflict (word, source) do nothing
  `;
}
