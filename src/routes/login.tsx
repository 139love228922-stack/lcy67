import { createFileRoute, Link } from "@tanstack/react-router";
import { useNavigate } from "@tanstack/react-router";
import { AccountForm } from "@/components/account-gate";
import { LangSwitch, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <main className="mx-auto grid min-h-screen w-full max-w-lg place-items-center px-5">
      <div className="w-full border border-accent bg-surface p-6">
        <div className="flex items-start justify-between gap-3">
          <p className="font-display text-xs tracking-widest text-accent">読み当て</p>
          <LangSwitch />
        </div>
        <h1 className="mt-2 text-3xl font-bold text-fg">{t("gateTitle")}</h1>
        <p className="mt-2 text-sm text-muted">{t("gateBody")}</p>
        <div className="mt-6">
          <AccountForm onDone={() => void navigate({ to: "/" })} />
        </div>
        <Link to="/" className="mt-6 inline-block font-display text-xs tracking-widest text-muted">
          {t("back")}
        </Link>
      </div>
    </main>
  );
}
