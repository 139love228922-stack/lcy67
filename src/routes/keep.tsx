import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AccountForm } from "@/components/account-gate";
import { adminBan, adminBoard, adminRemember, adminRestore } from "@/lib/admin.functions";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/keep")({ component: KeepPage });

const OWNER = "139love228922@gmail.com";

type Board = Awaited<ReturnType<typeof adminBoard>>;

function KeepPage() {
  const { user, isPending } = useCurrentUserState();
  const owner = user?.primaryEmail?.toLowerCase() === OWNER;
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [armed, setArmed] = useState<"remember" | "restore" | "">("");

  const load = useCallback(async () => {
    setError("");
    try {
      setBoard(await adminBoard());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load");
    }
  }, []);

  useEffect(() => {
    if (owner) void load();
  }, [owner, load]);

  async function run(kind: "remember" | "restore") {
    if (armed !== kind) {
      setArmed(kind);
      return;
    }
    setError("");
    setArmed("");
    try {
      if (kind === "remember") await adminRemember();
      else await adminRestore();
      setBoard(await adminBoard());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed");
    }
  }

  async function ban(userId: string, on: boolean) {
    setError("");
    try {
      await adminBan({ data: { userId, ban: on } });
      setBoard(await adminBoard());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed");
    }
  }

  if (isPending) {
    return (
      <main className="mx-auto grid min-h-screen max-w-lg place-items-center px-5">
        <p className="font-display text-xs tracking-widest text-muted">…</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto grid min-h-screen w-full max-w-lg place-items-center px-5">
        <div className="w-full border border-accent bg-surface p-5">
          <h1 className="text-2xl font-bold text-fg">Sign in</h1>
          <p className="mt-2 text-sm text-muted">Use the owner account. This page stays hidden from everyone else.</p>
          <div className="mt-4">
            <AccountForm onDone={() => window.location.reload()} />
          </div>
        </div>
      </main>
    );
  }

  if (!owner) {
    return (
      <main className="mx-auto grid min-h-screen max-w-lg place-items-center px-5">
        <p className="font-display text-xs tracking-widest text-muted">Not found</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-8 px-5 py-8">
      <header>
        <p className="font-display text-xs tracking-widest text-accent">PRIVATE</p>
        <h1 className="mt-2 text-3xl font-bold text-fg">Keep</h1>
        <p className="mt-2 text-sm text-muted">
          Other people can still edit or delete the live list. This copy stays here. Only this account can open it.
        </p>
      </header>

      <section className="border border-line bg-surface p-4">
        <h2 className="font-display text-xs tracking-widest text-accent">SECRET WORDS</h2>
        <p className="mt-3 text-sm text-fg">
          Live list {board?.live ?? "…"} · secret copy {board?.saved ?? "…"}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void run("remember")}
            className="h-10 border border-accent px-3 font-display text-xs tracking-widest text-accent"
          >
            {armed === "remember" ? "Confirm: update the secret copy" : "Save live words into the secret copy"}
          </button>
          <button
            type="button"
            onClick={() => void run("restore")}
            className="h-10 border border-hard px-3 font-display text-xs tracking-widest text-hard"
          >
            {armed === "restore" ? "Confirm: replace the live list" : "Put the secret words back"}
          </button>
        </div>
        {error ? <p className="mt-3 text-sm text-hard">{error}</p> : null}
        <ul className="mt-4 max-h-64 overflow-auto">
          {board?.savedWords.map((word) => (
            <li key={`${word.word}-${word.source}`} className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-sm">
              <span className="text-fg">{word.word}</span>
              <span className="min-w-0 flex-1 truncate text-muted">{word.source}</span>
              <span className="font-display text-xs tracking-widest text-muted">{word.rank}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="border border-line bg-surface p-4">
        <h2 className="font-display text-xs tracking-widest text-accent">ACCOUNTS</h2>
        <ul className="mt-3 flex flex-col gap-3">
          {board?.accounts.map((account) => (
            <li key={account.id} className="border border-line px-3 py-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-fg">{account.name}</p>
                  <p className="text-sm text-muted">{account.email}</p>
                  <p className="mt-1 text-xs text-muted">
                    {account.actions} actions
                    {account.lastAt ? ` · last ${account.lastAt.slice(0, 16).replace("T", " ")}` : ""}
                    {account.banned ? " · banned" : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void ban(account.id, !account.banned)}
                  className={`h-10 shrink-0 border px-3 font-display text-xs tracking-widest ${
                    account.banned ? "border-line text-muted" : "border-hard text-hard"
                  }`}
                >
                  {account.banned ? "Unban" : "Ban"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="border border-line bg-surface p-4">
        <h2 className="font-display text-xs tracking-widest text-accent">WHAT THEY DID</h2>
        <ul className="mt-3 max-h-80 overflow-auto">
          {board?.activity.map((item, index) => (
            <li key={`${item.at}-${index}`} className="border-b border-line py-2 text-sm">
              <p className="text-fg">
                {item.email || "unknown"} · {item.action}
              </p>
              <p className="text-muted">
                {item.detail} · {item.at.slice(0, 16).replace("T", " ")}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
