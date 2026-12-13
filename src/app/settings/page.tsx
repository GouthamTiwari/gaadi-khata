"use client";

// Settings, laid out like a phone's own settings: who is signed in (a profile
// card), the app and voice languages (each saved on this phone and to the
// account), the look, and for the public sample fleet only a switch for the
// ElevenLabs voice (to show the free fallback) and its data reset; then sign out.

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, ButtonLink, EmptyState, LanguageList, ListGroup, ListRow, NavBar, Screen, SegmentedControl, Sheet, Spinner, SwitchRow } from "@/components/ui";
import { homeFor } from "@/components/ui/account-checks";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { api, type MeResponse } from "@/components/ui/api";
import { langInfo, type AppLang } from "@/lib/langs";
import { useLang } from "@/lib/i18n/LangProvider";
import { resetTtsProvider } from "@/lib/speech/natural";
import { setVoiceServiceOff, voiceServiceOff } from "@/lib/speech/voice-service";
import { parseLook, saveLook, type Look } from "@/lib/ui/look";

/** The look only changes through this page, which refreshes; nothing to subscribe to. */
const noSubscribe = () => () => {};

export default function SettingsPage() {
  const router = useRouter();
  const { t, lang, setLang, adoptLang, voiceChoice, setVoiceLang, adoptVoiceLang } = useLang();
  // undefined = loading, null = not signed in (or the API is not there yet)
  const [me, setMe] = useState<MeResponse | null | undefined>(undefined);
  const [note, setNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  // The look is on <html data-ui>, set by the server layout from the gk_ui cookie.
  // Read after hydration (the server render has no document); a pick shows at once.
  const shownLook = useSyncExternalStore(noSubscribe, () => document.documentElement.dataset.ui ?? null, () => null);
  const [picked, setPicked] = useState<Look | null>(null);
  const look = picked ?? parseLook(shownLook);

  function pickLook(next: Look) {
    setPicked(next);
    saveLook(next);
    router.refresh();
  }
  // Whether the server has the ElevenLabs key set (never the key itself).
  const [config, setConfig] = useState<{ ttsProvider: string; sttProvider: string } | null>(null);
  // This phone's switch for ElevenLabs (read after hydration; the server render has no storage).
  const storedOff = useSyncExternalStore(noSubscribe, voiceServiceOff, () => false);
  const [serviceOff, setServiceOff] = useState<boolean | null>(null);
  const elevenOff = serviceOff ?? storedOff;
  const keySet = config?.ttsProvider === "elevenlabs" || config?.sttProvider === "elevenlabs";

  function toggleService(on: boolean) {
    setVoiceServiceOff(!on);
    setServiceOff(!on);
    resetTtsProvider(); // the next line spoken asks again which voice to use
  }

  useEffect(() => {
    api<MeResponse>("/api/me").then((res) => {
      const data = res.ok && res.data?.user ? res.data : null;
      if (data) {
        adoptLang(data.user.lang);
        adoptVoiceLang(data.user.voiceLang);
      }
      setMe(data);
    });
    void api<{ ttsProvider: string; sttProvider: string }>("/api/config").then((res) => setConfig(res.data));
  }, [adoptLang, adoptVoiceLang]);

  async function pick(code: AppLang) {
    setLangOpen(false);
    setLang(code);
    setNote(null);
    if (!me) return;
    const res = await api("/api/me", "PATCH", { lang: code });
    if (!res.ok) setNote(t("settings.langSaveFailed"));
  }

  /** null = the voice follows the app language. */
  async function pickVoice(code: AppLang | null) {
    setVoiceOpen(false);
    setVoiceLang(code);
    setNote(null);
    if (!me) return;
    const res = await api("/api/me", "PATCH", { voiceLang: code });
    if (!res.ok) setNote(t("settings.langSaveFailed"));
  }

  async function signOut() {
    setLeaving(true);
    await api("/api/auth/logout", "POST");
    router.replace("/");
  }

  const back = me ? homeFor(me.user.role) : "/";
  const owner = me?.user.role === "owner";
  return (
    <div className={owner ? "lg:ps-60" : ""}>
    <Screen tabBar={owner} className="gap-6 lg:max-w-2xl lg:pt-6">
      <NavBar
        title={t("settings.title")}
        leading={
          <ButtonLink href={back} variant="plain" size="md" icon="chevron-back" className={owner ? "lg:hidden" : ""}>
            {t("common.back")}
          </ButtonLink>
        }
      />

      {me === undefined && <Spinner size={28} label={t("common.loading")} className="self-center" />}

      {me === null && (
        <EmptyState
          icon="person"
          title={t("settings.notSignedIn")}
          action={
            <ButtonLink href="/" icon="lock">
              {t("welcome.signIn")}
            </ButtonLink>
          }
        />
      )}

      {me && <ProfileCard me={me} />}

      <ListGroup header={t("lang.title")} footer={t("lang.voiceHint")}>
        <ListRow
          icon="globe"
          label={t("lang.app")}
          value={<span lang={lang}>{langInfo(lang).name}</span>}
          onClick={() => setLangOpen(true)}
        />
        <ListRow
          icon="mic"
          label={t("lang.voice")}
          value={voiceChoice ? <span lang={voiceChoice}>{langInfo(voiceChoice).name}</span> : t("lang.sameAsApp")}
          onClick={() => setVoiceOpen(true)}
        />
      </ListGroup>

      <ListGroup header={t("look.title")}>
        <li className="p-2">
          <SegmentedControl<Look>
            label={t("look.title")}
            value={look}
            onChange={pickLook}
            segments={[
              // Named the way drivers would: the dark dashboard of a night run, and the red-cloth bahi khata.
              { value: "classic", label: t("look.night") },
              { value: "bahi", label: t("look.bahi") },
            ]}
          />
        </li>
      </ListGroup>

      <Sheet open={langOpen} onClose={() => setLangOpen(false)} title={t("lang.choose")} closeLabel={t("common.close")}>
        <LanguageList value={lang} onPick={pick} />
      </Sheet>
      <Sheet open={voiceOpen} onClose={() => setVoiceOpen(false)} title={t("lang.chooseVoice")} closeLabel={t("common.close")}>
        <div className="flex flex-col gap-4">
          <ListGroup>
            <ListRow icon="globe" label={t("lang.sameAsApp")} detail={langInfo(lang).name} selected={voiceChoice === null} onClick={() => void pickVoice(null)} />
          </ListGroup>
          <LanguageList value={voiceChoice} onPick={(code) => void pickVoice(code)} />
        </div>
      </Sheet>
      {note && (
        <p role="status" className="-mt-4 px-4 text-caption text-gk-yellow">
          {note}
        </p>
      )}

      {/* The sample fleet only: switch ElevenLabs off on this phone to see the free fallback at work. */}
      {me?.fleet.isSample && config && (
        <ListGroup header={t("settings.voiceTest")} footer={t(keySet ? "settings.elevenlabsHint" : "settings.elevenlabsNoKey")}>
          <li className="px-4 py-1">
            <SwitchRow icon="speaker" label={t("settings.elevenlabs")} checked={keySet && !elevenOff} disabled={!keySet} onChange={toggleService} />
          </li>
        </ListGroup>
      )}

      {owner && me?.fleet.isSample && <SampleReset />}

      {me && (
        <Button variant="destructive" icon="logout" fullWidth loading={leaving} onClick={signOut}>
          {t("settings.signOut")}
        </Button>
      )}
      <p className="text-center text-caption text-gk-subtle">{t("app.name")} · v2.5</p>
      {owner && <OwnerTabs fleetName={me?.fleet.name} />}
    </Screen>
    </div>
  );
}

/** Who is signed in, like the top of a phone's settings: initial, name, username, role and fleet. */
function ProfileCard({ me }: { me: MeResponse }) {
  const { t } = useLang();
  const initial = (me.user.name.trim()[0] ?? "?").toUpperCase();
  return (
    <section aria-label={t("settings.account")} className="flex items-center gap-4 rounded-gk-card bg-gk-surface p-4">
      <span aria-hidden className="inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-gk-brand text-title font-semibold text-white">
        {initial}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-title2 font-semibold">{me.user.name}</span>
        <span className="block truncate text-callout text-gk-subtle" dir="ltr">
          @{me.user.username}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-callout text-gk-subtle">
          <span className="rounded-full bg-gk-raised px-2 py-0.5 text-caption font-semibold text-gk-text">
            {t(me.user.role === "owner" ? "role.owner" : "role.driver")}
          </span>
          <bdi className="truncate">{me.fleet.name}</bdi>
        </span>
      </span>
    </section>
  );
}

/** The public sample fleet only: put its data back, after a second tap. */
function SampleReset() {
  const { t } = useLang();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function reset() {
    setBusy(true);
    setFailed(false);
    const res = await api("/api/owner/sample-reset", "POST");
    setBusy(false);
    if (res.ok) router.push("/owner");
    else setFailed(true);
  }

  return (
    <ListGroup header={t("sample.name")} footer={failed ? t("err.server") : t("sample.resetHint")}>
      {asking ? (
        <li className="grid grid-cols-2 gap-2 p-3">
          <Button variant="secondary" size="md" onClick={() => setAsking(false)} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="destructive" size="md" loading={busy} onClick={() => void reset()}>
            {t("common.yes")}
          </Button>
        </li>
      ) : (
        <ListRow icon="refresh" label={t("sample.reset")} onClick={() => setAsking(true)} />
      )}
    </ListGroup>
  );
}
