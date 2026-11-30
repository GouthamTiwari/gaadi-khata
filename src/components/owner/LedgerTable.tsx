"use client";

// Owner "Ledger" tab: every entry as a clean row (category icon, amount, truck,
// time, status, play). Tap a row for its details and why it was flagged.
// Cancelled rows stay visible, struck through (audit trail).

import { useEffect, useRef, useState } from "react";
import { Chip, EmptyState, Icon, StatusPill } from "@/components/ui";
import { CATEGORY_ICON, categoryKey, flagKey, paymentKey } from "@/components/driver/labels";
import { useLang } from "@/lib/i18n/LangProvider";
import { langInfo } from "@/lib/langs";
import { formatInr } from "@/lib/money";
import type { OwnerEntry } from "@/lib/owner-data";
import OwnerFrame from "./OwnerFrame";
import { useOwner } from "./OwnerContext";

export default function LedgerView() {
  const { t } = useLang();
  const { truckFilter, setTruckFilter } = useOwner();
  const audio = useAudioPlayer();
  return (
    <OwnerFrame title={t("tab.ledger")}>
      {(feed) => {
        const shown = feed.entries.filter((e) => truckFilter === null || e.truck_id === truckFilter);
        return (
          <>
            {feed.trucks.length > 1 && (
              <div role="group" aria-label={t("ledger.truck")} className="-mt-2 flex flex-wrap gap-2">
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
            {shown.length === 0 ? (
              <EmptyState icon="list" title={t("empty.noEntries")} hint={t("empty.noEntriesHint")} />
            ) : (
              <ul className="overflow-hidden rounded-gk-card bg-gk-surface">
                {shown.map((e) => (
                  <LedgerRow key={e.id} entry={e} nowMs={feed.serverTime} audio={audio} />
                ))}
              </ul>
            )}
          </>
        );
      }}
    </OwnerFrame>
  );
}

function useWhen() {
  const { lang } = useLang();
  const locale = langInfo(lang).bcp47;
  // Times are always India time, whatever the viewer's laptop is set to.
  const time = new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
  const day = new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
  return (ms: number, nowMs: number) => (day.format(ms) === day.format(nowMs) ? time.format(ms) : `${day.format(ms)}, ${time.format(ms)}`);
}

function LedgerRow({ entry, nowMs, audio }: { entry: OwnerEntry; nowMs: number; audio: AudioPlayer }) {
  const { t } = useLang();
  const when = useWhen();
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
      <div className="flex items-center gap-3 ps-4 pe-2">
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
            <Icon name={CATEGORY_ICON[entry.category] ?? "receipt"} size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block text-body font-semibold tabular-nums ${cancelled ? "text-gk-subtle line-through" : "text-gk-text"}`}
            >
              {formatInr(entry.amount_inr)}
            </span>
            <span className="block truncate text-caption text-gk-subtle">
              <bdi>{entry.truck_name ?? entry.truck_plate}</bdi> · {when(entry.created_at, nowMs)}
            </span>
          </span>
          {cancelled ? (
            <StatusPill tone="neutral">{t("status.cancelled")}</StatusPill>
          ) : flagged ? (
            <StatusPill tone="flag">{t("status.check")}</StatusPill>
          ) : (
            <StatusPill tone="saved" className="max-[380px]:hidden">
              {t("status.saved")}
            </StatusPill>
          )}
        </button>
        {/* Hidden when there is no clip (seed rows, Android, tiny clips). */}
        {entry.audio_url ? <PlayButton entry={entry} audio={audio} /> : <span aria-hidden className="size-12 shrink-0" />}
      </div>
      {open && (
        <div className="flex flex-col gap-2 pb-4 pe-4 ps-[4.25rem] motion-safe:animate-gk-fade-in">
          <p className="text-callout text-gk-subtle">{details.join(" · ")}</p>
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
