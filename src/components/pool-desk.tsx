import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { RANKS, type Ask, type Question, type Rank } from "@/data/questions";
import {
  deletePoolQuestion,
  hideSeed,
  savePoolQuestion,
  saveSeed,
  type PoolQuestion,
} from "@/lib/pool.functions";
import { suggestRank } from "@/lib/jlpt";
import { useI18n } from "@/lib/i18n";

const RANK_TEXT: Record<Rank, string> = {
  easy: "text-ez",
  normal: "text-mid",
  hard: "text-hard",
  nightmare: "text-night",
};

const EMPTY = {
  word: "",
  source: "",
  rank: "normal" as Rank,
  choices: ["", ""],
  answer: "A",
  ask: "choice" as Ask,
  prompt: "",
};

export function PoolDesk({
  pool,
  seeds,
  owner,
  onChange,
}: {
  pool: PoolQuestion[];
  seeds: Question[];
  owner: boolean;
  onChange: () => void;
}) {
  const { t } = useI18n();
  const { user, isPending } = useCurrentUserState();
  const [open, setOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [seedId, setSeedId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [armed, setArmed] = useState<number | null>(null);
  const [tip, setTip] = useState<ReturnType<typeof suggestRank>>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setTip(suggestRank(form.word)), 200);
    return () => window.clearTimeout(id);
  }, [form.word]);

  function issues() {
    const notes: string[] = [];
    if (!form.word.trim() || !form.source.trim()) return notes;
    if (form.ask === "type") {
      if (!form.prompt.trim()) notes.push(t("needReading"));
      return notes;
    }
    const filled = form.choices.map((choice) => choice.trim()).filter(Boolean);
    const folded = filled.map((choice) => choice.toLocaleLowerCase());
    if (new Set(folded).size !== folded.length) notes.push(t("dupChoice"));
    const index = form.answer.charCodeAt(0) - 65;
    if (!form.choices[index]?.trim()) notes.push(t("badAnswer"));
    if (form.ask === "reverse" && !form.prompt.trim()) notes.push(t("needReading"));
    return notes;
  }
  const warnings = open ? issues() : [];

  function startNew() {
    setEditing(null);
    setSeedId(null);
    setForm(EMPTY);
    setError("");
    setOpen(true);
  }

  function startEdit(question: PoolQuestion) {
    setSeedId(null);
    setEditing(question.id);
    setForm({
      word: question.word,
      source: question.source,
      rank: question.rank,
      choices: question.choices.slice(),
      answer: question.answer,
      ask: question.ask,
      prompt: question.prompt,
    });
    setError("");
    setOpen(true);
  }

  function startSeed(question: Question) {
    setEditing(null);
    setSeedId(question.id);
    setForm({
      word: question.word,
      source: question.source,
      rank: question.rank,
      choices: question.choices.map((choice) => choice.reading),
      answer: question.answer,
      ask: question.ask ?? "choice",
      prompt: question.prompt ?? question.choices.find((choice) => choice.key === question.answer)?.reading ?? "",
    });
    setError("");
    setOpen(true);
  }

  async function submit() {
    if (warnings.length) {
      setError(warnings[0] ?? "");
      return;
    }
    setPending(true);
    setError("");
    try {
      const data = {
        word: form.word,
        source: form.source,
        rank: form.rank,
        answer: form.ask === "type" ? form.prompt : form.answer,
        choices: form.ask === "type" ? [form.prompt] : form.choices,
        ask: form.ask,
        prompt: form.prompt,
      };
      if (seedId != null) await saveSeed({ data: { ...data, seedId } });
      else await savePoolQuestion({ data: { ...data, id: editing ?? undefined } });
      setOpen(false);
      onChange();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("couldNotSave"));
    } finally {
      setPending(false);
    }
  }

  async function remove(id: number) {
    setError("");
    try {
      await deletePoolQuestion({ data: id });
      setArmed(null);
      onChange();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("couldNotDelete"));
    }
  }

  const formNode = open && user ? (
    <form
      className="mt-3 grid gap-3 border border-accent bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="font-display text-xs tracking-widest text-accent">
        {seedId != null ? t("original") : editing == null ? t("newWord") : t("editWord")}
      </p>
      <div className="flex flex-wrap gap-2">
        {(["choice", "type", "reverse"] as Ask[]).map((ask) => (
          <button
            key={ask}
            type="button"
            onClick={() => setForm({ ...form, ask })}
            className={`h-10 border px-3 font-display text-xs tracking-widest ${
              form.ask === ask ? "border-accent bg-accent text-ink" : "border-line text-fg"
            }`}
          >
            {t(ask === "choice" ? "askChoice" : ask === "type" ? "askType" : "askReverse")}
          </button>
        ))}
      </div>
      <label className="grid gap-1 text-sm text-muted">
        {t("wordLabel")}
        <input
          value={form.word}
          onChange={(event) => setForm({ ...form, word: event.target.value })}
          className="h-12 border border-line bg-bg px-3 text-fg"
          maxLength={32}
        />
      </label>
      <label className="grid gap-1 text-sm text-muted">
        {t("fromLabel")}
        <input
          value={form.source}
          onChange={(event) => setForm({ ...form, source: event.target.value })}
          className="h-12 border border-line bg-bg px-3 text-fg"
          maxLength={80}
        />
      </label>
      <label className="grid gap-1 text-sm text-muted">
        {t("rankLabel")}
        <select
          value={form.rank}
          onChange={(event) => setForm({ ...form, rank: event.target.value as Rank })}
          className="h-12 border border-line bg-bg px-3 text-fg"
        >
          {(Object.keys(RANKS) as Rank[]).map((rank) => (
            <option key={rank} value={rank}>
              {t(rank)} +{RANKS[rank].points}
            </option>
          ))}
        </select>
      </label>
      {form.word.trim() ? (
        <p className="text-sm text-muted">
          {tip ? `${tip.guess ? t("kanjiGuess") : t("jlpt")} N${tip.n} · ${t(tip.rank)}. ` : `${t("noLevel")} `}
          {tip ? (
            <button
              type="button"
              className="font-display text-xs tracking-widest text-accent"
              onClick={() => setForm({ ...form, rank: tip.rank })}
            >
              {t("useThis")}
            </button>
          ) : null}
        </p>
      ) : null}
      {form.ask !== "choice" ? (
        <label className="grid gap-1 text-sm text-muted">
          {t("readingLabel")}
          <input
            value={form.prompt}
            onChange={(event) => setForm({ ...form, prompt: event.target.value })}
            className="h-12 border border-line bg-bg px-3 text-fg"
            maxLength={40}
          />
        </label>
      ) : null}
      {form.ask !== "type"
        ? form.choices.map((choice, index) => (
            <label key={index} className="grid gap-1 text-sm text-muted">
              {t("choice", { k: String.fromCharCode(65 + index) })}
              <input
                value={choice}
                onChange={(event) => {
                  const choices = form.choices.slice();
                  choices[index] = event.target.value;
                  setForm({ ...form, choices });
                }}
                className="h-12 border border-line bg-bg px-3 text-fg"
                maxLength={40}
              />
            </label>
          ))
        : null}
      {form.ask !== "type" ? (
        <div className="flex gap-3">
          {form.choices.length < 6 ? (
            <button
              type="button"
              className="font-display text-xs tracking-widest text-accent"
              onClick={() => setForm({ ...form, choices: [...form.choices, ""] })}
            >
              {t("addChoice")}
            </button>
          ) : null}
          {form.choices.length > 2 ? (
            <button
              type="button"
              className="font-display text-xs tracking-widest text-muted"
              onClick={() => setForm({ ...form, choices: form.choices.slice(0, -1), answer: "A" })}
            >
              {t("removeLast")}
            </button>
          ) : null}
        </div>
      ) : null}
      {form.ask !== "type" ? (
        <label className="grid gap-1 text-sm text-muted">
          {t("rightAnswer")}
          <select
            value={form.answer}
            onChange={(event) => setForm({ ...form, answer: event.target.value })}
            className="h-12 border border-line bg-bg px-3 text-fg"
          >
            {form.choices.map((_, index) => (
              <option key={index} value={String.fromCharCode(65 + index)}>
                {String.fromCharCode(65 + index)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {warnings.map((warning) => (
        <p key={warning} className="text-sm text-hard">
          {warning}
        </p>
      ))}
      {error ? <p className="text-sm text-hard">{error}</p> : null}
      <button
        type="submit"
        disabled={pending || warnings.length > 0}
        className="h-12 border border-accent bg-accent font-display text-sm tracking-widest text-ink disabled:bg-raised disabled:text-muted"
      >
        {pending ? t("saving") : t("savePool")}
      </button>
    </form>
  ) : null;

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-display text-xs tracking-widest text-muted">{t("wordPool")}</h2>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setListOpen((value) => !value)}
            className="font-display text-xs tracking-widest text-muted"
          >
            {listOpen ? t("poolHide") : t("poolShow")}
          </button>
          {user ? (
            <button type="button" onClick={startNew} className="font-display text-xs tracking-widest text-accent">
              {t("addWord")}
            </button>
          ) : null}
        </div>
      </div>
      {formNode}
      {isPending ? <p className="text-sm text-muted">{t("linking")}</p> : null}
      {!isPending && !user ? <p className="text-sm text-muted">{t("poolNeed")}</p> : null}
      {listOpen ? (
        <ul className="mt-3 flex flex-col gap-2">
          {pool.map((question) => (
            <li key={question.id} className="border border-line bg-surface px-3 py-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={`font-display text-xs tracking-widest ${RANK_TEXT[question.rank]}`}>
                    {t(question.rank)} · {t(question.ask === "type" ? "askType" : question.ask === "reverse" ? "askReverse" : "askChoice")}
                  </p>
                  <p className="text-lg font-bold text-fg">{question.word}</p>
                  <p className="text-sm text-muted">
                    {t("from")} {question.source}
                  </p>
                </div>
                {user ? (
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => startEdit(question)}
                      className="font-display text-xs tracking-widest text-accent"
                    >
                      {t("edit")}
                    </button>
                    <button
                      type="button"
                      onClick={() => (armed === question.id ? remove(question.id) : setArmed(question.id))}
                      className="font-display text-xs tracking-widest text-hard"
                    >
                      {armed === question.id ? t("confirm") : t("delete")}
                    </button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
          {owner
            ? seeds.map((question) => (
                <li key={`seed-${question.id}`} className="border border-line bg-surface px-3 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-display text-xs tracking-widest text-accent">{t("original")}</p>
                      <p className="text-lg font-bold text-fg">{question.word}</p>
                      <p className="text-sm text-muted">
                        {t("from")} {question.source}
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => startSeed(question)}
                        className="font-display text-xs tracking-widest text-accent"
                      >
                        {t("edit")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void hideSeed({ data: question.id }).then(onChange)}
                        className="font-display text-xs tracking-widest text-hard"
                      >
                        {t("delete")}
                      </button>
                    </div>
                  </div>
                </li>
              ))
            : null}
        </ul>
      ) : null}
    </section>
  );
}
