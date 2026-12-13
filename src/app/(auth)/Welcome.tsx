"use client";

// Welcome flow on "/": language → (sign in | create a fleet | join a fleet).
// The sample fleet's accounts are not shown here (finale, 13 Dec): sign in with
// their usernames and PINs. /api/auth/demo still exists for tests and scripts.
// One screen with steps instead of many routes, so the chosen language and the
// "already signed in?" check happen once.

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { CATEGORY_ICON, categoryKey } from "@/components/driver/labels";
import { Button, Card, FieldError, Icon, LanguageList, LogoMark, NavBar, PinField, Screen, Spinner, TextField, type IconName } from "@/components/ui";
import { apiErrorKey, checkAccountForm, homeFor, lockedText, normalizeJoinCode, normalizeUsername, type FieldErrors } from "@/components/ui/account-checks";
import { api, type MeResponse } from "@/components/ui/api";
import type { MsgKey } from "@/lib/i18n/core";
import { useLang } from "@/lib/i18n/LangProvider";
import { formatInr } from "@/lib/money";

type Step = "lang" | "home" | "login" | "owner" | "driver";
type Mode = "login" | "owner" | "driver";

interface AuthAnswer {
  user?: { role?: string };
  fleet?: { joinCode?: string };
}

export function Welcome() {
  const router = useRouter();
  const { t, chosen, lang, setLang, adoptLang } = useLang();
  const [checking, setChecking] = useState(true);
  const [step, setStep] = useState<Step | null>(null);

  // Already signed in → straight to the right screen. 401/404/offline → show welcome.
  useEffect(() => {
    let live = true;
    api<MeResponse>("/api/me").then((res) => {
      if (!live) return;
      if (res.ok && res.data?.user) {
        adoptLang(res.data.user.lang);
        router.replace(homeFor(res.data.user.role));
      } else setChecking(false);
    });
    return () => {
      live = false;
    };
  }, [router, adoptLang]);

  if (checking) {
    return (
      <Screen className="items-center justify-center">
        <Spinner size={32} label={t("common.loading")} />
      </Screen>
    );
  }

  const view: Step = step ?? (chosen ? "home" : "lang");

  if (view === "lang") {
    return (
      <Screen>
        <NavBar title={t("lang.choose")} />
        <LanguageList
          value={chosen ? lang : null}
          onPick={(code) => {
            setLang(code);
            setStep("home");
          }}
        />
      </Screen>
    );
  }

  if (view === "home") return <Home onStep={setStep} />;
  return <AccountForm mode={view} onBack={() => setStep("home")} />;
}

function Home({ onStep }: { onStep: (s: Step) => void }) {
  const { t } = useLang();

  return (
    <div className="gk-screen grid min-h-dvh text-gk-text lg:grid-cols-[1.15fr_1fr]">
      <Showcase />
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 lg:min-h-0 lg:max-w-lg lg:justify-center lg:px-10">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-3 text-title2 font-semibold">
            <LogoMark size={40} />
            {t("app.name")}
          </span>
          <Button variant="plain" size="md" icon="globe" aria-label={t("lang.change")} onClick={() => onStep("lang")} />
        </div>

        <header className="flex flex-col gap-2">
          <h1 className="text-balance text-title font-semibold tracking-tight lg:text-large-title">{t("welcome.hero")}</h1>
          <p className="text-body text-gk-subtle">{t("app.tagline")}</p>
        </header>

        {/* On a phone the "say it → it's in the ledger" preview sits here; on a laptop it fills the left half. */}
        <SpeakPreview className="lg:hidden" />

        {/* The actions sit at the bottom, in thumb reach: one main button, then the two ways in for new people. */}
        <div className="mt-auto flex flex-col gap-4 lg:mt-2">
          <Button fullWidth size="xl" icon="lock" onClick={() => onStep("login")}>
            {t("welcome.signIn")}
          </Button>
          <p className="flex items-center gap-3 text-caption text-gk-subtle">
            <span aria-hidden className="h-px flex-1 bg-gk-muted" />
            {t("welcome.newHere")}
            <span aria-hidden className="h-px flex-1 bg-gk-muted" />
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Choice icon="truck" title={t("welcome.createFleet")} hint={t("welcome.createFleetHint")} onClick={() => onStep("owner")} />
            <Choice icon="key" title={t("welcome.joinFleet")} hint={t("welcome.joinFleetHint")} onClick={() => onStep("driver")} />
          </div>
        </div>

      </main>
    </div>
  );
}

/** Create or join: two equal tiles side by side under the main button. */
function Choice({ icon, title, hint, onClick }: { icon: IconName; title: string; hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-28 flex-col items-start gap-2 rounded-[18px] border border-gk-muted/70 bg-gk-surface/40 p-4 text-start transition-[transform,background-color,border-color] duration-150 ease-gk-spring hover:border-gk-subtle hover:bg-gk-surface active:scale-[0.98] motion-reduce:transition-none"
    >
      <span className="inline-flex size-9 items-center justify-center rounded-[11px] bg-gk-raised text-gk-text">
        <Icon name={icon} size={19} />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-body font-semibold leading-tight">{title}</span>
        <span className="text-caption text-gk-subtle">{hint}</span>
      </span>
    </button>
  );
}

/** Laptops only: what the app does, as one spoken spend turning into ledger rows. */
/** What the app does, in one picture: a spoken sentence becomes ledger lines. Decorative. */
function SpeakPreview({ className = "" }: { className?: string }) {
  const { t } = useLang();
  const rows: { cat: "diesel" | "toll" | "food"; amount: number }[] = [
    { cat: "diesel", amount: 11400 },
    { cat: "toll", amount: 460 },
    { cat: "food", amount: 320 },
  ];
  return (
    <div aria-hidden className={`flex max-w-md flex-col gap-3 ${className}`}>
      <p className="flex items-center gap-3 self-start rounded-[22px] rounded-es-md bg-gk-raised px-4 py-3 text-callout lg:px-5 lg:py-4 lg:text-body">
        <Icon name="mic" size={20} className="shrink-0 text-gk-sky" />
        {t("mic.example")}
      </p>
      <ul className="ms-6 rounded-[22px] border border-gk-text/[0.08] bg-gk-surface px-4 lg:ms-10 lg:bg-gk-ink lg:px-5">
        {rows.map((r) => (
          <li key={r.cat} className="flex min-h-12 items-center gap-3 border-b border-gk-text/[0.06] last:border-b-0 lg:min-h-16">
            <span className="inline-flex size-8 items-center justify-center rounded-[10px] bg-gk-raised lg:size-9">
              <Icon name={CATEGORY_ICON[r.cat]} size={18} />
            </span>
            <span className="flex-1 text-callout lg:text-body">{t(categoryKey(r.cat))}</span>
            <span className="text-callout font-semibold tabular-nums lg:text-body">{formatInr(r.amount)}</span>
            <Icon name="check" size={17} className="text-gk-green" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Showcase() {
  const { t } = useLang();
  return (
    <aside className="relative hidden flex-col justify-center gap-10 overflow-hidden bg-gk-surface px-14 lg:flex">
      <SpeakPreview />
      <section aria-labelledby="how-title" className="flex max-w-md flex-col gap-4">
        <h2 id="how-title" className="text-title2 font-semibold">
          {t("how.title")}
        </h2>
        <ol className="flex flex-col gap-3 text-body text-gk-subtle">
          {(["how.step1", "how.step2", "how.step3"] as const).map((key, i) => (
            <li key={key} className="flex gap-3">
              <span className="font-semibold tabular-nums text-gk-text">{i + 1}.</span>
              {t(key)}
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}

const ROUTE: Record<Mode, string> = {
  login: "/api/auth/login",
  owner: "/api/auth/owner-signup",
  driver: "/api/auth/driver-join",
};

const INTRO: Record<Mode, MsgKey> = {
  login: "auth.loginIntro",
  owner: "auth.ownerIntro",
  driver: "auth.driverIntro",
};

const TITLE: Record<Mode, MsgKey> = {
  login: "welcome.signIn",
  owner: "welcome.createFleet",
  driver: "welcome.joinFleet",
};

function AccountForm({ mode, onBack }: { mode: Mode; onBack: () => void }) {
  const router = useRouter();
  const { t, lang } = useLang();
  const [form, setForm] = useState({ name: "", fleetName: "", username: "", pin: "", joinCode: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<MsgKey | null>(null);
  // A locked sign-in: how long to wait, as the server said ("Try again in 15 min").
  const [waitSec, setWaitSec] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [role, setRole] = useState<string | undefined>(undefined);

  const set = (field: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [field]: value }));
  const err = (field: keyof FieldErrors) => (errors[field] ? t(errors[field]!) : null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = checkAccountForm(form, mode);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;

    const username = normalizeUsername(form.username);
    const body =
      mode === "login"
        ? { username, pin: form.pin }
        : mode === "owner"
          ? { name: form.name.trim(), fleetName: form.fleetName.trim(), username, pin: form.pin, lang }
          : { joinCode: normalizeJoinCode(form.joinCode), name: form.name.trim(), username, pin: form.pin, lang };

    setBusy(true);
    const res = await api<AuthAnswer>(ROUTE[mode], "POST", body);
    if (!res.ok) {
      setServerError(apiErrorKey(res.status, res.code));
      setWaitSec(res.retryAfterSec ?? null);
      setBusy(false);
      return;
    }
    // A new owner first sees the join code to share; everyone else goes straight in.
    if (mode === "owner" && res.data?.fleet?.joinCode) {
      setRole(res.data.user?.role);
      setJoinCode(res.data.fleet.joinCode);
    } else router.replace(homeFor(res.data?.user?.role));
  }

  if (joinCode) {
    return (
      <Screen className="justify-center gap-6 text-center">
        <Icon name="check" size={48} className="self-center text-gk-green" />
        <h1 className="text-title font-semibold">{t("auth.fleetCreated")}</h1>
        <Card className="flex flex-col gap-2">
          <p className="text-callout text-gk-subtle">{t("auth.shareCode")}</p>
          <p dir="ltr" className="font-mono text-large-title font-semibold tracking-[0.2em]">
            {joinCode}
          </p>
          <p className="text-caption text-gk-subtle">{t("auth.shareCodeHelp")}</p>
        </Card>
        <Button fullWidth onClick={() => router.replace(homeFor(role ?? "owner"))}>
          {t("common.continue")}
        </Button>
      </Screen>
    );
  }

  const newAccount = mode !== "login";
  return (
    <Screen>
      <NavBar
        title={t(TITLE[mode])}
        leading={
          <Button variant="plain" size="md" icon="chevron-back" onClick={onBack}>
            {t("common.back")}
          </Button>
        }
      />
      <p className="mb-5 text-callout text-gk-subtle">{t(INTRO[mode])}</p>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        {mode === "driver" && (
          <TextField
            label={t("field.joinCode")}
            hint={t("field.joinCodeHint")}
            error={err("joinCode")}
            value={form.joinCode}
            onChange={(e) => set("joinCode")(normalizeJoinCode(e.target.value))}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            className="[&_input]:font-mono [&_input]:tracking-[0.2em]"
          />
        )}
        {newAccount && (
          <TextField label={t("field.name")} error={err("name")} value={form.name} onChange={(e) => set("name")(e.target.value)} autoComplete="name" />
        )}
        {mode === "owner" && (
          <TextField
            label={t("field.fleetName")}
            hint={t("field.fleetNameHint")}
            error={err("fleetName")}
            value={form.fleetName}
            onChange={(e) => set("fleetName")(e.target.value)}
            autoComplete="organization"
          />
        )}
        <TextField
          label={t("field.username")}
          hint={newAccount ? t("field.usernameHint") : undefined}
          error={err("username")}
          value={form.username}
          onChange={(e) => set("username")(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
          dir="ltr"
        />
        <PinField
          label={t("field.pin")}
          hint={newAccount ? t("field.pinNewHint") : undefined}
          error={err("pin")}
          value={form.pin}
          onChange={set("pin")}
          autoComplete={newAccount ? "new-password" : "current-password"}
        />
        {serverError && <FieldError>{serverError === "err.locked" && waitSec ? lockedText(t, waitSec) : t(serverError)}</FieldError>}
        <Button type="submit" fullWidth loading={busy} loadingLabel={t("common.loading")} className="mt-2">
          {t(mode === "login" ? "welcome.signIn" : mode === "owner" ? "auth.createButton" : "auth.joinButton")}
        </Button>
      </form>
      {mode === "login" && (
        <>
          <p className="mt-4 text-caption text-gk-subtle">{t("auth.forgotPin")}</p>
        </>
      )}
    </Screen>
  );
}
