"use client";

// One expense in full, as a sheet: the amount and what it was for, who spent it,
// where and when, how it was paid, what the driver said (and his voice), the bill
// photo, and why it needs a check. Opened from the ledger and from "To check".

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { clockTime, Icon, PhotoThumb, Sheet, Spinner, StatusPill } from "@/components/ui";
import { api } from "@/components/ui/api";
import { CATEGORY_ICON, categoryKey, flagKey } from "@/components/driver/labels";
import { mapsUrl } from "@/lib/geo";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import { paidText, type BillEntry } from "./paid";
import type { OwnerEntry } from "@/lib/owner-data";

interface EntrySheetProps {
  /** The entry to show; null closes the sheet. */
  entryId: number | null;
  /** Already loaded (the ledger has it); otherwise it is fetched. */
  known?: BillEntry | null;
  onClose: () => void;
}

export function EntrySheet({ entryId, known = null, onClose }: EntrySheetProps) {
  const { t } = useLang();
  const [loaded, setLoaded] = useState<{ id: number; entry: BillEntry | null } | null>(null);
  const entry = known && known.id === entryId ? known : loaded?.id === entryId ? loaded.entry : null;
  const missing = loaded?.id === entryId && loaded.entry === null;

  useEffect(() => {
    if (entryId === null || (known && known.id === entryId)) return;
    let live = true;
    void api<{ entry: OwnerEntry }>(`/api/owner/entries/${entryId}`).then((res) => {
      if (live) setLoaded({ id: entryId, entry: res.data?.entry ?? null });
    });
    return () => {
      live = false;
    };
  }, [entryId, known]);

  return (
    <Sheet open={entryId !== null} onClose={onClose} title={entry ? t(categoryKey(entry.category)) : t("detail.title")} closeLabel={t("common.close")}>
      {entry ? (
        <EntryBody entry={entry} />
      ) : missing ? (
        <p className="text-body text-gk-subtle">{t("detail.gone")}</p>
      ) : (
        <Spinner size={28} label={t("common.loading")} className="self-center py-8" />
      )}
    </Sheet>
  );
}

function EntryBody({ entry }: { entry: BillEntry }) {
  const { t, lang } = useLang();
  const bcp47 = langInfo(lang).bcp47;
  const cancelled = entry.status === "cancelled";
  const flagged = !cancelled && entry.flags.length > 0;
  const day = new Intl.DateTimeFormat(bcp47, { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" }).format(entry.created_at);
  const position = entry.lat !== null && entry.lng !== null ? { lat: entry.lat, lng: entry.lng } : null;
  const litres = entry.quantity !== null ? `${entry.quantity} ${entry.unit === "litre" ? t("unit.litre") : (entry.unit ?? "")}`.trim() : null;
  const facts: [label: string, value: string | null][] = [
    [t("ledger.truck"), entry.truck_name ? `${entry.truck_name} · ${entry.truck_plate}` : entry.truck_plate],
    [t("ledger.driver"), entry.driver_name],
    [t("ledger.time"), `${day}, ${clockTime(entry.created_at, bcp47)}`],
    [t("field.payment"), paidText(entry, t)],
    [t("field.quantity"), litres],
    [t("field.place"), entry.place],
    [t("field.paidTo"), entry.counterparty],
  ];

  return (
    <div className="flex flex-col gap-5" data-testid="entry-detail">
      <div className="flex items-center gap-4">
        <span className={`inline-flex size-14 shrink-0 items-center justify-center rounded-[16px] ${flagged ? "bg-gk-red/15 text-gk-red" : "bg-gk-raised text-gk-text"}`}>
          <Icon name={CATEGORY_ICON[entry.category] ?? "receipt"} size={28} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={`text-[2rem] font-semibold leading-tight tabular-nums ${cancelled ? "text-gk-subtle line-through" : "text-gk-text"}`}>
            {formatInr(entry.amount_inr)}
          </p>
          <p className="text-callout text-gk-subtle">{t(categoryKey(entry.category))}</p>
        </div>
        {cancelled ? <StatusPill tone="neutral">{t("status.cancelled")}</StatusPill> : flagged ? <StatusPill tone="flag">{t("status.check")}</StatusPill> : null}
      </div>

      {flagged && (
        <section aria-labelledby="detail-why" className="flex flex-col gap-2 rounded-[16px] bg-gk-red/10 p-4">
          <h3 id="detail-why" className="text-callout font-semibold text-gk-red">
            {t("detail.why")}
          </h3>
          <ul className="flex flex-col gap-2">
            {entry.flags.map((f) => {
              const key = flagKey(f.rule);
              // The worked-out reason exists in English and Hindi; other languages get the short label only.
              const detail = lang === "hi" ? f.hi : lang === "en" ? f.en : null;
              return (
                <li key={f.rule} className="flex items-start gap-2 text-callout">
                  <Icon name="flag" size={16} className="mt-0.5 shrink-0 text-gk-red" />
                  <span>
                    <span className="font-medium text-gk-text">{key ? t(key) : f.en}</span>
                    {detail && key && <span className="block text-gk-subtle">{detail}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <dl className="flex flex-col overflow-hidden rounded-[16px] bg-gk-raised/40">
        {facts
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-gk-text/[0.06] px-4 py-3 last:border-b-0">
              <dt className="text-callout text-gk-subtle">{label}</dt>
              <dd className="min-w-0 text-end text-callout font-medium">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
      </dl>

      {(entry.transcript || entry.audio_url) && (
        <section aria-labelledby="detail-said" className="flex flex-col gap-3">
          <h3 id="detail-said" className="text-callout font-semibold">
            {t("detail.said")}
          </h3>
          {entry.transcript && (
            <p className="rounded-[16px] bg-gk-raised/40 px-4 py-3 text-body" dir="auto">
              “{entry.transcript}”
            </p>
          )}
          {entry.audio_url && <VoiceNote src={entry.audio_url} />}
        </section>
      )}

      {entry.photo_url && (
        <section aria-labelledby="detail-photo" className="flex flex-col gap-3">
          <h3 id="detail-photo" className="text-callout font-semibold">
            {t("photo.bill")}
          </h3>
          <PhotoThumb src={entry.photo_url} label={t("photo.bill")} className="h-64 w-full max-w-xs" />
        </section>
      )}

      <div className="flex flex-wrap gap-x-5">
        {position && (
          <a href={mapsUrl(position)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center gap-1.5 text-callout text-gk-sky hover:underline">
            <Icon name="pin" size={16} />
            {t("map.open")}
          </a>
        )}
        <Link href={`/owner/reports/trip/${entry.trip_id}`} className="inline-flex min-h-12 items-center gap-1.5 text-callout text-gk-sky hover:underline">
          <Icon name="paper" size={16} />
          {t("sheet.title")}
        </Link>
      </div>
    </div>
  );
}

/** Play or stop the driver's own voice note. */
function VoiceNote({ src }: { src: string }) {
  const { t } = useLang();
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => ref.current?.pause(), []);

  function toggle() {
    if (playing) {
      ref.current?.pause();
      setPlaying(false);
      return;
    }
    ref.current?.pause();
    const el = new Audio(src);
    ref.current = el;
    el.onended = () => setPlaying(false);
    el.onerror = () => {
      setPlaying(false);
      setFailed(true);
    };
    setFailed(false);
    setPlaying(true);
    el.play().catch(() => {
      setPlaying(false);
      setFailed(true);
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={playing}
        className={`inline-flex min-h-12 items-center gap-2 self-start rounded-full px-5 text-callout font-semibold transition-colors ${
          playing ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text"
        }`}
      >
        <Icon name={playing ? "stop" : "play"} size={18} />
        {playing ? t("ledger.stop") : t("ledger.play")}
      </button>
      {failed && <p className="text-caption text-gk-yellow">{t("voice.playFailed")}</p>}
    </div>
  );
}
