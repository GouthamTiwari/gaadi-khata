"use client";

// Settings: who is signed in, the app language and the voice language (each
// saved on this phone and to the account), which optional voice features are on,
// the sample fleet's reset, sign out.

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, ButtonLink, EmptyState, LanguageList, ListGroup, ListRow, NavBar, Screen, SegmentedControl, Sheet, Spinner } from "@/components/ui";
import { homeFor } from "@/components/ui/account-checks";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { api, type MeResponse } from "@/components/ui/api";
import { langInfo, type AppLang } from "@/lib/langs";
import { useLang } from "@/lib/i18n/LangProvider";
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
  // Which optional, key-based features the server has on. Never the keys themselves.
  const [config, setConfig] = useState<{ aiEnabled: boolean; ttsProvider: string } | null>(null);

  useEffect(() => {
    api<MeResponse>("/api/me").then((res) => {
      const data = res.ok && res.data?.user ? res.data : null;
      if (data) {
        adoptLang(data.user.lang);
        adoptVoiceLang(data.user.voiceLang);
      }
      setMe(data);
    });
    void api<{ aiEnabled: boolean; ttsProvider: string }>("/api/config").then((res) => setConfig(res.data));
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

      {me && (
        <ListGroup header={t("settings.account")}>
          <ListRow
            icon={me.user.role === "owner" ? "person" : "truck"}
            label={me.user.name}
            detail={<span dir="ltr">@{me.user.username}</span>}
            value={t(me.user.role === "owner" ? "role.owner" : "role.driver")}
          />
        </ListGroup>
      )}

      <ListGroup header={t("lang.title")}>
        <ListRow
          icon="globe"
          label={t("lang.app")}
          value={<span lang={lang}>{langInfo(lang).name}</span>}
          onClick={() => setLangOpen(true)}
        />
        <ListRow
          icon="mic"
          label={t("lang.voice")}
          detail={t("lang.voiceHint")}
          value={voiceChoice ? <span lang={voiceChoice}>{langInfo(voiceChoice).name}</span> : t("lang.sameAsApp")}
          onClick={() => setVoiceOpen(true)}
        />
      </ListGroup>
      <ListGroup header={t("look.title")}>
        <div className="p-2">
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
        </div>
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

      {config && (
        <ListGroup header={t("settings.voice")}>
          <ListRow icon="speaker" label={t("settings.naturalVoice")} value={t(config.ttsProvider === "elevenlabs" ? "settings.on" : "key.notSet")} />
          <ListRow icon="sparkle" label={t("settings.ai")} value={t(config.aiEnabled ? "settings.on" : "key.notSet")} />
        </ListGroup>
      )}

      {owner && me?.fleet.isSample && <SampleReset />}

      {me && (
        <Button variant="destructive" icon="logout" fullWidth loading={leaving} onClick={signOut}>
          {t("settings.signOut")}
        </Button>
      )}
      {owner && <OwnerTabs fleetName={me?.fleet.name} />}
    </Screen>
    </div>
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
