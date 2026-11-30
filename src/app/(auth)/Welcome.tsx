"use client";

// Welcome flow on "/": language → (demo | sign in | create a fleet | join a fleet).
// One screen with steps instead of many routes, so the chosen language and the
// "already signed in?" check happen once.

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, FieldError, Icon, LanguageList, ListGroup, ListRow, NavBar, PinField, Screen, Spinner, TextField } from "@/components/ui";
import { apiErrorKey, checkAccountForm, homeFor, normalizeJoinCode, normalizeUsername, type FieldErrors } from "@/components/ui/account-checks";
import { api, type MeResponse } from "@/components/ui/api";
import type { MsgKey } from "@/lib/i18n";
import { useLang } from "@/lib/i18n/LangProvider";

type Step = "lang" | "home" | "login" | "owner" | "driver";
type Mode = "login" | "owner" | "driver";
type Demo = "owner" | "raju" | "suresh";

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
  const router = useRouter();
  const { t } = useLang();
  const [busy, setBusy] = useState<Demo | null>(null);
  const [error, setError] = useState<MsgKey | null>(null);

  async function demo(as: Demo) {
    setBusy(as);
    setError(null);
    const res = await api<AuthAnswer>("/api/auth/demo", "POST", { as });
    if (res.ok) router.replace(homeFor(res.data?.user?.role));
    else {
      setError(apiErrorKey(res.status, res.code));
      setBusy(null);
    }
  }

  return (
    <Screen className="gap-6">
      <div className="flex justify-end">
        <Button variant="plain" size="md" icon="globe" aria-label={t("lang.change")} onClick={() => onStep("lang")} />
      </div>

      <header className="flex flex-col items-center gap-3 pt-2 text-center">
        <span className="flex size-20 items-center justify-center rounded-[24px] bg-gk-surface text-gk-text shadow-gk-soft">
          <Icon name="truck" size={44} />
        </span>
        <h1 className="text-large-title font-semibold">{t("app.name")}</h1>
        <p className="text-callout text-gk-subtle">{t("app.tagline")}</p>
      </header>

      <Card className="flex flex-col gap-3">
        <div>
          <h2 className="text-title2 font-semibold">{t("demo.title")}</h2>
          <p className="text-caption text-gk-subtle">{t("demo.hint")}</p>
        </div>
        <Button fullWidth icon="person" loading={busy === "owner"} disabled={busy !== null} onClick={() => demo("owner")}>
          {t("demo.owner")}
        </Button>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" icon="truck" loading={busy === "raju"} disabled={busy !== null} onClick={() => demo("raju")}>
            {t("demo.raju")}
          </Button>
          <Button variant="secondary" icon="truck" loading={busy === "suresh"} disabled={busy !== null} onClick={() => demo("suresh")}>
            {t("demo.suresh")}
          </Button>
        </div>
        {error && <FieldError>{t(error)}</FieldError>}
      </Card>

      <ListGroup>
        <ListRow icon="lock" label={t("welcome.signIn")} onClick={() => onStep("login")} trailing={<Chevron />} />
        <ListRow icon="people" label={t("welcome.createFleet")} detail={t("welcome.createFleetHint")} onClick={() => onStep("owner")} trailing={<Chevron />} />
        <ListRow icon="plus" label={t("welcome.joinFleet")} detail={t("welcome.joinFleetHint")} onClick={() => onStep("driver")} trailing={<Chevron />} />
      </ListGroup>

      <section aria-labelledby="how-title" className="flex flex-col gap-3 px-1 pb-4">
        <h2 id="how-title" className="text-caption font-semibold uppercase tracking-wide text-gk-subtle">
          {t("how.title")}
        </h2>
        <ol className="flex flex-col gap-3">
          {(["how.step1", "how.step2", "how.step3"] as const).map((key, i) => (
            <li key={key} className="flex items-start gap-3 text-callout text-gk-text">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gk-raised text-caption font-semibold tabular-nums">
                {i + 1}
              </span>
              <span className="pt-0.5">{t(key)}</span>
            </li>
          ))}
        </ol>
      </section>
    </Screen>
  );
}

function Chevron() {
  return <Icon name="chevron" size={18} className="me-4 self-center text-gk-muted" />;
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

/** Seeded demo sign-ins, shown on the sign-in screen so nobody has to guess them. */
const DEMO_LOGINS: { label: MsgKey; username: string; pin: string }[] = [
  { label: "demo.owner", username: "ramesh", pin: "1234" },
  { label: "demo.raju", username: "raju", pin: "1111" },
  { label: "demo.suresh", username: "suresh", pin: "2222" },
];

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
        {serverError && <FieldError>{t(serverError)}</FieldError>}
        <Button type="submit" fullWidth loading={busy} loadingLabel={t("common.loading")} className="mt-2">
          {t(mode === "login" ? "welcome.signIn" : mode === "owner" ? "auth.createButton" : "auth.joinButton")}
        </Button>
      </form>
      {mode === "login" && (
        <>
          <p className="mt-4 text-caption text-gk-subtle">{t("auth.forgotPin")}</p>
          <Card className="mt-6 flex flex-col gap-3">
            <div>
              <h2 className="text-body font-semibold">{t("auth.demoAccounts")}</h2>
              <p className="text-caption text-gk-subtle">{t("auth.demoTapToFill")}</p>
            </div>
            <ul className="flex flex-col gap-2">
              {DEMO_LOGINS.map((d) => (
                <li key={d.username}>
                  <button
                    type="button"
                    onClick={() => {
                      setForm((f) => ({ ...f, username: d.username, pin: d.pin }));
                      setErrors({});
                      setServerError(null);
                    }}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-gk-raised px-4 text-start transition-colors duration-150 hover:bg-gk-muted"
                  >
                    <span className="text-callout text-gk-text">{t(d.label)}</span>
                    <span dir="ltr" className="font-mono text-callout tabular-nums text-gk-subtle">
                      {d.username} · {d.pin}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </Screen>
  );
}
