import { useState } from "react";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { LangSwitch, useI18n } from "@/lib/i18n";

const EMAIL_KEY = "yomiate-account-email";

function savedEmail() {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function AccountForm({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"up" | "in">("in");
  const [email, setEmail] = useState(savedEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function withProvider(providerId: string) {
    setPending(true);
    setError("");
    try {
      await signIn(providerId, { callbackURL: "/" });
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("gateError"));
    } finally {
      setPending(false);
    }
  }

  async function submit() {
    setPending(true);
    setError("");
    try {
      const name = email.split("@")[0] || "player";
      const result =
        mode === "up"
          ? await authClient.signUp.email({ email, password, name })
          : await authClient.signIn.email({ email, password, rememberMe: true });
      if (result.error) {
        const code = result.error.code ?? "";
        const message = result.error.message ?? "";
        if (code.includes("USER_ALREADY") || /already/i.test(message)) {
          setMode("in");
          setError(t("alreadyAccount"));
          return;
        }
        if (code === "INVALID_EMAIL_OR_PASSWORD" || /invalid email or password/i.test(message)) {
          setError(t("badLogin"));
          return;
        }
        setError(message || t("gateError"));
        return;
      }
      try {
        localStorage.setItem(EMAIL_KEY, email);
      } catch {
        /* ignore */
      }
      await authClient.getSession();
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("gateError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-3">
      {GROK_PROVIDERS.map((provider) => (
        <button
          key={provider.providerId}
          type="button"
          disabled={pending}
          onClick={() => void withProvider(provider.providerId)}
          className="h-12 border border-accent bg-accent font-display text-sm tracking-widest text-ink disabled:bg-raised disabled:text-muted"
        >
          {t("continueWith", { name: provider.label })}
        </button>
      ))}
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="grid gap-1 text-sm text-muted">
          {t("email")}
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-12 border border-line bg-bg px-3 text-fg"
          />
        </label>
        <label className="grid gap-1 text-sm text-muted">
          {t("password")}
          <input
            type="password"
            required
            minLength={8}
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="h-12 border border-line bg-bg px-3 text-fg"
          />
        </label>
        {error ? <p className="text-sm text-hard">{error}</p> : null}
        <button
          type="submit"
          disabled={pending}
          className="h-12 border border-accent font-display text-sm tracking-widest text-accent disabled:text-muted"
        >
          {pending ? t("signing") : mode === "up" ? t("create") : t("signIn")}
        </button>
        <button
          type="button"
          className="font-display text-xs tracking-widest text-accent"
          onClick={() => {
            setMode(mode === "up" ? "in" : "up");
            setError("");
          }}
        >
          {mode === "up" ? t("haveAccount") : t("needAccount")}
        </button>
      </form>
    </div>
  );
}

export function AccountGate({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-bg/80 px-5 py-8" role="dialog" aria-modal="true">
      <div className="w-full max-w-md border border-accent bg-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-display text-xs tracking-widest text-accent">読み当て</p>
          <LangSwitch />
        </div>
        <h2 className="mt-3 text-2xl font-bold text-fg">{t("gateTitle")}</h2>
        <p className="mt-2 text-sm text-muted">{t("gateBody")}</p>
        <div className="mt-4">
          <AccountForm onDone={onClose} />
        </div>
        <button type="button" onClick={onClose} className="mt-3 font-display text-xs tracking-widest text-muted">
          {t("close")}
        </button>
      </div>
    </div>
  );
}