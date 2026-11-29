"use client";

// Settings: who is signed in, the language (saved on this phone and to the account), sign out.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ButtonLink, EmptyState, LanguageList, ListGroup, ListRow, NavBar, Screen, Spinner } from "@/components/ui";
import { homeFor } from "@/components/ui/account-checks";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { api, type MeResponse } from "@/components/ui/api";
import type { AppLang } from "@/lib/langs";
import { useLang } from "@/lib/i18n/LangProvider";

export default function SettingsPage() {
  const router = useRouter();
  const { t, lang, setLang, adoptLang } = useLang();
  // undefined = loading, null = not signed in (or the API is not there yet)
  const [me, setMe] = useState<MeResponse | null | undefined>(undefined);
  const [note, setNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    api<MeResponse>("/api/me").then((res) => {
      const data = res.ok && res.data?.user ? res.data : null;
      if (data) adoptLang(data.user.lang);
      setMe(data);
    });
  }, [adoptLang]);

  async function pick(code: AppLang) {
    setLang(code);
    setNote(null);
    if (!me) return;
    const res = await api("/api/me", "PATCH", { lang: code });
    if (!res.ok) setNote(t("settings.langSaveFailed"));
  }

  async function signOut() {
    setLeaving(true);
    await api("/api/auth/logout", "POST");
    router.replace("/");
  }

  const back = me ? homeFor(me.user.role) : "/";
  return (
    <Screen className={`gap-6 ${me?.user.role === "owner" ? "pb-[calc(env(safe-area-inset-bottom)+96px)]" : ""}`}>
      <NavBar
        title={t("settings.title")}
        leading={
          <ButtonLink href={back} variant="plain" size="md" icon="chevron-back">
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

      <LanguageList header={t("lang.title")} value={lang} onPick={pick} />
      {note && (
        <p role="status" className="-mt-4 px-4 text-caption text-gk-yellow">
          {note}
        </p>
      )}

      {me && (
        <Button variant="destructive" icon="logout" fullWidth loading={leaving} onClick={signOut}>
          {t("settings.signOut")}
        </Button>
      )}
      {me?.user.role === "owner" && <OwnerTabs />}
    </Screen>
  );
}
