"use client";

// Fleet tab → Trip money rules: the owner decides the daily bhatta, whether the
// driver shares in saved diesel, and whether (and how strictly) the app looks at
// diesel at all. Every choice is his; the app only does the sums.

import { useState, type FormEvent } from "react";
import { Button, Chip, FieldError, Panel, SectionLabel, SwitchRow, TextField } from "@/components/ui";
import { api } from "@/components/ui/api";
import { useLang } from "@/lib/i18n/LangProvider";
import type { MsgKey } from "@/lib/i18n/core";
import { BACHAT_SHARES, DIESEL_MARGINS, MAX_BHATTA_PER_DAY_INR, type MoneyRules as Rules } from "@/lib/pay";
import { useOwner } from "./OwnerContext";

export default function MoneyRules({ rules }: { rules: Rules }) {
  const { t } = useLang();
  const { refresh } = useOwner();
  const [bhatta, setBhatta] = useState(String(rules.bhattaPerDayInr));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  // A new value from the server (saved here or elsewhere) replaces what the box shows.
  const [shown, setShown] = useState(rules.bhattaPerDayInr);
  if (shown !== rules.bhattaPerDayInr) {
    setShown(rules.bhattaPerDayInr);
    setBhatta(String(rules.bhattaPerDayInr));
  }

  const clean = bhatta.replace(/[\s,₹]/g, "");
  const bhattaN = /^\d+$/.test(clean) ? Number(clean) : null;
  const bhattaBad = bhattaN === null || bhattaN > MAX_BHATTA_PER_DAY_INR;

  async function save(change: Partial<Rules>) {
    setBusy(true);
    setError(null);
    setSaved(false);
    const res = await api("/api/fleet/rules", "PATCH", change);
    setBusy(false);
    if (!res.ok) setError(res.status === 0 ? "err.network" : "err.server");
    else setSaved(true);
    await refresh();
  }

  function saveBhatta(e: FormEvent) {
    e.preventDefault();
    if (bhattaBad || bhattaN === rules.bhattaPerDayInr) return;
    void save({ bhattaPerDayInr: bhattaN! });
  }

  return (
    <Panel aria-labelledby="money-rules" className="flex flex-col gap-5">
      <div>
        <SectionLabel id="money-rules">{t("rules.title")}</SectionLabel>
        <p className="text-callout text-gk-subtle">{t("rules.hint")}</p>
      </div>

      <form onSubmit={saveBhatta} noValidate className="flex flex-col gap-1.5">
        <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label={t("rules.bhatta")}
            inputMode="numeric"
            dir="ltr"
            placeholder="500"
            value={bhatta}
            onChange={(e) => {
              setBhatta(e.target.value);
              setSaved(false);
            }}
            error={bhattaBad ? t("err.wholeRupees") : null}
          />
        </div>
        <Button type="submit" variant="secondary" size="md" disabled={bhattaBad || bhattaN === rules.bhattaPerDayInr} loading={busy} loadingLabel={t("common.loading")}>
          {t("common.save")}
        </Button>
        </div>
        <p className="px-1 text-caption text-gk-subtle">{t("rules.bhattaHint")}</p>
      </form>

      <fieldset className="flex flex-col gap-2">
        <legend className="px-1 text-callout font-medium text-gk-subtle">{t("rules.bachat")}</legend>
        <div className="flex flex-wrap gap-2">
          {BACHAT_SHARES.map((pct) => (
            <Chip key={pct} selected={rules.bachatSharePct === pct} disabled={busy} onClick={() => void save({ bachatSharePct: pct })}>
              {pct === 0 ? t("rules.off") : t("rules.share", { pct })}
            </Chip>
          ))}
        </div>
        <p className="px-1 text-caption text-gk-subtle">{t("rules.bachatHint")}</p>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t("rules.diesel")}</legend>
        <SwitchRow icon="fuel" label={t("rules.diesel")} hint={t("rules.dieselHint")} checked={rules.dieselCheck} disabled={busy} onChange={(on) => void save({ dieselCheck: on })} />
        {rules.dieselCheck && (
          <div className="flex flex-wrap gap-2">
            {DIESEL_MARGINS.map((pct) => (
              <Chip key={pct} selected={rules.dieselMarginPct === pct} disabled={busy} onClick={() => void save({ dieselMarginPct: pct })}>
                {pct === 0 ? t("rules.exact") : t("rules.margin", { pct })}
              </Chip>
            ))}
          </div>
        )}
      </fieldset>

      <div aria-live="polite" className="empty:hidden">
        {error && <FieldError>{t(error)}</FieldError>}
        {saved && !error && <p className="text-callout text-gk-green">{t("rules.saved")}</p>}
      </div>
    </Panel>
  );
}
