import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useI18n } from "@/lib/i18n";
import { listRanks, previewStanding, saveRank, type RankRow, type Standing } from "@/lib/pool.functions";

export function RankBoard({
  score,
  correct = 0,
  total = 0,
}: {
  score?: number;
  correct?: number;
  total?: number;
}) {
  const { t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const [rows, setRows] = useState<RankRow[]>([]);
  const [standing, setStanding] = useState<Standing | null>(null);
  const [name, setName] = useState("");
  const [placed, setPlaced] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listRanks()
      .then((board) => {
        if (!cancelled) setRows(board);
      })
      .catch(() => {
        if (!cancelled) setError("boardDown");
      });
    if (user && score != null) {
      previewStanding({ data: score })
        .then((next) => {
          if (cancelled) return;
          setStanding(next);
          setName(next.savedName);
        })
        .catch(() => {
          if (!cancelled) setError("boardDown");
        });
    }
    return () => {
      cancelled = true;
    };
  }, [user?.id, score]);

  async function claim() {
    setPending(true);
    setError("");
    try {
      const rank = await saveRank({ data: { name, score: score ?? 0, correct, total } });
      setPlaced(rank);
      setRows(await listRanks());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("couldNotSave"));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mt-8 border border-line bg-surface p-4">
      <p className="font-display text-xs tracking-widest text-accent">{t("top100")}</p>
      {isPending ? <p className="mt-3 text-sm text-muted">{t("checking")}</p> : null}
      {!isPending && !user ? <p className="mt-3 text-sm text-muted">{t("boardNeed")}</p> : null}
      {standing?.inTop && placed == null ? (
        <div className="mt-3">
          <p className="text-fg">{t("landAt", { n: standing.rank })}</p>
          <p className="mt-1 text-sm text-muted">{t("makeName")}</p>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void claim();
            }}
          >
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={20}
              placeholder={t("name")}
              className="h-12 min-w-0 flex-1 border border-line bg-bg px-3 text-fg"
            />
            <button
              type="submit"
              disabled={pending}
              className="h-12 border border-accent bg-accent px-4 font-display text-xs tracking-widest text-ink disabled:bg-raised disabled:text-muted"
            >
              {pending ? "…" : t("enter")}
            </button>
          </form>
        </div>
      ) : null}
      {placed != null ? <p className="mt-3 text-fg">{t("lockedIn", { n: placed })}</p> : null}
      {standing && !standing.inTop ? (
        <p className="mt-3 text-sm text-muted">
          {standing.savedScore > 0 ? t("outsideBest", { n: standing.savedScore }) : t("outside")}
        </p>
      ) : null}
      {error ? <p className="mt-3 text-sm text-hard">{t(error)}</p> : null}
      <ol className="mt-4 max-h-64 overflow-auto">
        {rows.map((row, index) => (
          <li key={`${row.displayName}-${index}`} className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm">
            <span className="text-muted tabular-nums">{index + 1}</span>
            <span className="min-w-0 flex-1 truncate text-fg">{row.displayName}</span>
            <span className="font-display tabular-nums text-accent">{row.score}</span>
          </li>
        ))}
      </ol>
      {rows.length === 0 && !isPending ? <p className="mt-3 text-sm text-muted">{t("noNames")}</p> : null}
    </section>
  );
}
