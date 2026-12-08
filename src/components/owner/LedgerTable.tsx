"use client";

// Owner "Ledger" tab: every entry as a clean row (category icon, amount, truck,
// time, status, play). Tap a row for its details and why it was flagged.
// Cancelled rows stay visible, struck through (audit trail).

import { useEffect, useRef, useState } from "react";
import { Chip, clockTime, EmptyState, Icon, PhotoThumb, StatusPill } from "@/components/ui";
import { CATEGORY_ICON, categoryKey, flagKey, paymentKey } from "@/components/driver/labels";
import { istDayStart, spendTotal } from "@/lib/dashboard";
import { mapsUrl } from "@/lib/geo";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import type { OwnerEntry } from "@/lib/owner-data";
import OwnerFrame from "./OwnerFrame";
import { useOwner } from "./OwnerContext";
import TripLinks from "./TripLinks";

export default function LedgerView() {
  const { t } = useLang();
  const { truckFilter, setTruckFilter } = useOwner();
  const audio = useAudioPlayer();
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  return (
    <OwnerFrame title={t("tab.ledger")}>
      {(feed) => {
        const shown = feed.entries.filter(
          (e) =>
            (truckFilter === null || e.truck_id === truckFilter) &&
            (!onlyFlagged || (e.status === "confirmed" && e.flags.length > 0)),
        );
        // One truck chosen: its current (or last) trip can be opened as a sheet or sent.
        const trip = feed.trucks.find((tr) => tr.truck.id === truckFilter)?.trip;
        return (
          <>
            {feed.trucks.length > 0 && (
              <div role="group" aria-label={t("ledger.truck")} className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&>*]:shrink-0">
                <Chip icon="flag" selected={onlyFlagged} onClick={() => setOnlyFlagged((v) => !v)}>
                  {t("dash.toCheck")}
                </Chip>
                <Chip selected={truckFilter === null} onClick={() => setTruckFilter(null)}>
                  {t("ledger.allTrucks")}
                </Chip>
                {feed.trucks.map((tr) => (
                  <Chip key={tr.truck.id} selected={truckFilter === tr.truck.id} onClick={() => setTruckFilter(tr.truck.id)}>
                    <bdi>{tr.truck.name ?? tr.truck.plate}</bdi>
                  </Chip>
                ))}
              </div>
            )}
            {trip && <TripLinks tripId={trip.id} />}
            {shown.length === 0 ? (
              onlyFlagged ? (
                <EmptyState icon="check" title={t("flag.none")} />
              ) : (
                <EmptyState icon="list" title={t("empty.noEntries")} hint={t("empty.noEntriesHint")} />
              )
            ) : (
              byDay(shown).map(({ day, rows }) => (
                <DaySection key={day} day={day} rows={rows} audio={audio} clips={shown.some((e) => e.audio_url !== null)} />
              ))
            )}
          </>
        );
      }}
    </OwnerFrame>
  );
}

/** Entries (newest first) grouped by India day. */
function byDay(entries: OwnerEntry[]): { day: number; rows: OwnerEntry[] }[] {
  const days: { day: number; rows: OwnerEntry[] }[] = [];
  for (const e of entries) {
    const day = istDayStart(e.created_at);
    const last = days.at(-1);
    if (last?.day === day) last.rows.push(e);
    else days.push({ day, rows: [e] });
  }
  return days;
}

interface DaySectionProps {
  day: number;
  rows: OwnerEntry[];
  audio: AudioPlayer;
  /** Some entry in the list has a voice clip: every row then keeps room for ▶, so amounts line up. */
  clips: boolean;
}

/** One day: its date and spend total, then its entries. */
function DaySection({ day, rows, audio, clips }: DaySectionProps) {
  const { lang } = useLang();
  const date = new Intl.DateTimeFormat(langInfo(lang).bcp47, { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "long" });
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-baseline justify-between gap-3 px-1 text-callout">
        <span className="font-semibold">{date.format(day)}</span>
        <span className="tabular-nums text-gk-subtle">{formatInr(spendTotal(rows))}</span>
      </h2>
      <ul className="overflow-hidden rounded-[20px] border border-gk-text/[0.08] bg-gk-surface">
        {rows.map((e) => (
          <LedgerRow key={e.id} entry={e} audio={audio} clips={clips} />
        ))}
      </ul>
    </section>
  );
}

function LedgerRow({ entry, audio, clips }: { entry: OwnerEntry; audio: AudioPlayer; clips: boolean }) {
  const { t, lang } = useLang();
  const time = clockTime(entry.created_at, langInfo(lang).bcp47);
  const position = entry.lat !== null && entry.lng !== null ? { lat: entry.lat, lng: entry.lng } : null;
  const [open, setOpen] = useState(false);
  const cancelled = entry.status === "cancelled";
  const flagged = !cancelled && entry.flags.length > 0;
  const details = [
    t(categoryKey(entry.category)),
    t(paymentKey(entry.payment_mode)),
    entry.quantity !== null ? `${entry.quantity} ${entry.unit === "litre" ? t("unit.litre") : (entry.unit ?? "")}`.trim() : null,
    entry.place,
    entry.driver_name,
  ].filter(Boolean);

  return (
    <li className="group border-b border-gk-muted/30 last:border-b-0">
      <div className={`flex items-center gap-3 ps-4 ${clips ? "pe-2" : "pe-4"}`}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 text-start"
        >
          <span
            className={`inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] ${
              flagged ? "bg-gk-red/15 text-gk-red" : "bg-gk-raised text-gk-text"
            }`}
          >
            <Icon name={CATEGORY_ICON[entry.category] ?? "receipt"} size={21} />
          </span>
          <span className="min-w-0 flex-1 lg:flex-[1.4]">
            <span className="block truncate text-callout font-medium">{t(categoryKey(entry.category))}</span>
            <span className="flex items-center gap-1.5 text-caption text-gk-subtle">
              <span className="min-w-0 truncate">
                <bdi>{entry.truck_name ?? entry.truck_plate}</bdi> · {time}
              </span>
              {entry.photo_url && <Icon name="camera" size={15} label={t("photo.bill")} className="text-gk-sky" />}
            </span>
          </span>
          {/* Laptops have room for the facts a phone shows after a tap. */}
          <span className="hidden min-w-0 flex-1 truncate text-callout text-gk-subtle lg:block">{entry.driver_name}</span>
          <span className="hidden min-w-0 flex-1 truncate text-callout text-gk-subtle lg:block">{t(paymentKey(entry.payment_mode))}</span>
          <span className="hidden min-w-0 flex-1 truncate text-callout text-gk-subtle lg:block">{entry.place}</span>
          <span className="flex shrink-0 justify-end empty:hidden lg:w-32 lg:empty:flex">
            {cancelled ? (
              <StatusPill tone="neutral">{t("status.cancelled")}</StatusPill>
            ) : flagged ? (
              <>
                <StatusPill tone="flag" className="max-sm:hidden">
                  {t("status.check")}
                </StatusPill>
                <Icon name="flag" size={18} label={t("status.check")} className="text-gk-red sm:hidden" />
              </>
            ) : null}
          </span>
          <span
            className={`shrink-0 text-end text-body font-semibold tabular-nums lg:w-28 ${cancelled ? "text-gk-subtle line-through" : "text-gk-text"}`}
          >
            {formatInr(entry.amount_inr)}
          </span>
        </button>
        {entry.audio_url ? <PlayButton entry={entry} audio={audio} /> : clips && <span aria-hidden className="size-12 shrink-0" />}
      </div>
      {open && (
        <div className="flex flex-col gap-2 pb-4 pe-4 ps-[4.25rem] motion-safe:animate-gk-fade-in">
          <p className="text-callout text-gk-subtle">{details.join(" · ")}</p>
          {entry.transcript && <p className="text-callout text-gk-text">“{entry.transcript}”</p>}
          {entry.photo_url && <PhotoThumb src={entry.photo_url} label={t("photo.bill")} className="h-40 w-32" />}
          {position && (
            <a href={mapsUrl(position)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center gap-1.5 self-start text-callout text-gk-sky hover:underline">
              <Icon name="pin" size={16} />
              {t("map.open")}
            </a>
          )}
          {flagged && (
            <ul className="flex flex-col gap-1.5">
              {entry.flags.map((f) => {
                const key = flagKey(f.rule);
                return (
                  <li key={f.rule} className="flex items-start gap-2 text-callout text-gk-red">
                    <Icon name="flag" size={16} className="mt-0.5" />
                    <span>{key ? t(key) : f.en}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {audio.failedId === entry.id && <p className="text-caption text-gk-yellow">{t("voice.playFailed")}</p>}
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Audio playback: one <audio> object for the whole list, so starting a clip
// stops the one already playing.
// ---------------------------------------------------------------------------

interface AudioPlayer {
  playingId: number | null;
  failedId: number | null;
  toggle: (entry: OwnerEntry) => void;
}

function useAudioPlayer(): AudioPlayer {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [failedId, setFailedId] = useState<number | null>(null);

  useEffect(() => () => ref.current?.pause(), []);

  const toggle = (entry: OwnerEntry) => {
    if (!entry.audio_url) return;
    const current = ref.current;
    if (current && playingId === entry.id) {
      current.pause();
      setPlayingId(null);
      return;
    }
    current?.pause();
    const el = new Audio(entry.audio_url);
    ref.current = el;
    el.onended = () => setPlayingId((id) => (id === entry.id ? null : id));
    el.onerror = () => {
      setPlayingId((id) => (id === entry.id ? null : id));
      setFailedId(entry.id);
    };
    setFailedId(null);
    setPlayingId(entry.id);
    el.play().catch(() => {
      setPlayingId((id) => (id === entry.id ? null : id));
      setFailedId(entry.id);
    });
  };

  return { playingId, failedId, toggle };
}

function PlayButton({ entry, audio }: { entry: OwnerEntry; audio: AudioPlayer }) {
  const { t } = useLang();
  const playing = audio.playingId === entry.id;
  return (
    <button
      type="button"
      onClick={() => audio.toggle(entry)}
      aria-pressed={playing}
      aria-label={playing ? t("ledger.stop") : t("ledger.play")}
      className={`inline-flex size-12 shrink-0 items-center justify-center rounded-full transition-colors ${
        playing ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text"
      }`}
    >
      <Icon name={playing ? "stop" : "play"} size={18} />
    </button>
  );
}
