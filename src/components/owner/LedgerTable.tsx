"use client";

import { useEffect, useRef, useState } from "react";
import { formatInr } from "@/lib/money";
import type { OwnerEntry } from "@/lib/owner-data";
import type { Category, PaymentMode } from "@/lib/types";

export const CATEGORY_LABELS: Record<Category, string> = {
  diesel: "Diesel / डीज़ल",
  toll: "Toll / टोल",
  driver_advance: "Advance / एडवांस",
  loading_unloading: "Loading / लोडिंग",
  repair: "Repair / मरम्मत",
  food: "Food / खाना",
  police_rto: "Police-RTO / पुलिस",
  parking: "Parking / पार्किंग",
  freight_received: "Freight / भाड़ा",
  other: "Other / अन्य",
};

export const MODE_LABELS: Record<PaymentMode, string> = {
  cash: "Cash / नकद",
  upi: "UPI",
  card: "Card / कार्ड",
  fastag: "FASTag",
  bank_transfer: "Bank / बैंक",
  credit: "Credit / उधार",
  unknown: "Not said / पता नहीं",
};

// Times are always shown in India time, whatever the viewer's laptop is set to.
const timeFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});
const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

function formatWhen(ms: number, nowMs: number): { time: string; date: string | null } {
  const sameDay = dateFmt.format(ms) === dateFmt.format(nowMs);
  return { time: timeFmt.format(ms), date: sameDay ? null : dateFmt.format(ms) };
}

interface LedgerTableProps {
  entries: OwnerEntry[];
  /** "Now" for deciding whether to show the date; passed in so render stays pure. */
  nowMs: number;
}

/**
 * The ledger. Inside its own horizontally scrolling box, so on a 360 px phone
 * the table scrolls sideways while the page itself does not.
 * Cancelled rows stay visible with a "Cancelled / रद्द" status (audit trail).
 */
export default function LedgerTable({ entries, nowMs }: LedgerTableProps) {
  const audio = useAudioPlayer();

  return (
    <div
      role="region"
      aria-label="Ledger, scrolls sideways / हिसाब, बगल में खिसकाएँ"
      tabIndex={0}
      className="w-full overflow-x-auto rounded-2xl border-2 border-neutral-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
    >
      <table className="w-full min-w-[60rem] border-collapse text-left text-base">
        <caption className="sr-only">Ledger, newest first / हिसाब, नई एंट्री पहले</caption>
        <thead className="bg-neutral-900 text-white">
          <tr>
            <Th>Time / समय</Th>
            <Th>Truck / ट्रक</Th>
            <Th>Driver / ड्राइवर</Th>
            <Th>Category / किस्म</Th>
            <Th className="text-right">Amount / रकम</Th>
            <Th>Mode / तरीका</Th>
            <Th>Audio / आवाज़</Th>
            <Th>Status / स्थिति</Th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <LedgerRow key={e.id} entry={e} nowMs={nowMs} audio={audio} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th scope="col" className={`whitespace-nowrap px-3 py-3 text-sm font-semibold ${className}`}>
      {children}
    </th>
  );
}

function LedgerRow({ entry, nowMs, audio }: { entry: OwnerEntry; nowMs: number; audio: AudioPlayer }) {
  const cancelled = entry.status === "cancelled";
  const flagged = !cancelled && entry.flags.length > 0;
  const when = formatWhen(entry.created_at, nowMs);
  const rowTone = cancelled ? "bg-neutral-100 text-neutral-600" : flagged ? "bg-red-50" : "bg-white";
  const details = [
    entry.quantity !== null ? `${entry.quantity} ${entry.unit ?? ""}`.trim() : null,
    entry.place,
  ].filter(Boolean);

  return (
    <tr className={`border-t border-neutral-300 align-top ${rowTone}`}>
      <td className="whitespace-nowrap px-3 py-3">
        {when.time}
        {when.date && <span className="block text-sm text-neutral-700">{when.date}</span>}
      </td>
      <td className="whitespace-nowrap px-3 py-3 font-semibold">{entry.truck_plate}</td>
      <td className="px-3 py-3">{entry.driver_name ?? "—"}</td>
      <td className="px-3 py-3">
        <span className="whitespace-nowrap">{CATEGORY_LABELS[entry.category]}</span>
        {details.length > 0 && <span className="block text-sm text-neutral-700">{details.join(" · ")}</span>}
      </td>
      <td className={`whitespace-nowrap px-3 py-3 text-right font-bold ${cancelled ? "line-through" : ""}`}>
        {formatInr(entry.amount_inr)}
      </td>
      <td className="whitespace-nowrap px-3 py-3">{MODE_LABELS[entry.payment_mode]}</td>
      <td className="px-3 py-3">
        {/* Hidden when there is no clip (seed rows, Android, tiny clips). */}
        {entry.audio_url && <PlayButton entry={entry} audio={audio} />}
      </td>
      <td className="min-w-64 px-3 py-3">
        <StatusCell entry={entry} cancelled={cancelled} flagged={flagged} />
      </td>
    </tr>
  );
}

function StatusCell({ entry, cancelled, flagged }: { entry: OwnerEntry; cancelled: boolean; flagged: boolean }) {
  if (cancelled) {
    return (
      <span className="inline-flex rounded-full bg-neutral-600 px-3 py-1 text-sm font-semibold text-white">
        Cancelled / रद्द
      </span>
    );
  }
  if (!flagged) {
    return (
      <span className="inline-flex rounded-full bg-green-800 px-3 py-1 text-sm font-semibold text-white">
        Confirmed / पक्का
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <span className="inline-flex w-fit rounded-full bg-red-700 px-3 py-1 text-sm font-bold text-white">
        ⚑ Flagged / जाँचें
      </span>
      <ul className="flex flex-col gap-2">
        {entry.flags.map((f) => (
          <li key={f.rule} className="text-sm leading-snug text-red-900">
            <span className="block font-semibold">{f.en}</span>
            <span className="block" lang="hi">
              {f.hi}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Audio playback: one <audio> object for the whole table, so starting a clip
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
  const playing = audio.playingId === entry.id;
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => audio.toggle(entry)}
        aria-pressed={playing}
        aria-label={playing ? "Stop voice note / आवाज़ रोकें" : "Play driver's voice note / ड्राइवर की आवाज़ सुनें"}
        className="inline-flex size-12 items-center justify-center rounded-full bg-neutral-900 text-xl text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 active:bg-neutral-700"
      >
        <span aria-hidden="true">{playing ? "■" : "▶"}</span>
      </button>
      {audio.failedId === entry.id && (
        <span className="text-sm text-red-800">Clip not available / क्लिप नहीं मिली</span>
      )}
    </div>
  );
}
