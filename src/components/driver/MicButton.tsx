"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { Icon } from "@/components/ui";
import { pressOutcome } from "@/lib/speech/stt";

export type MicState = "idle" | "starting" | "listening" | "finishing";

interface MicButtonProps {
  state: MicState;
  /** Voice is not available here; the button still explains why when pressed. */
  unavailable?: boolean;
  onStart: () => void;
  onStop: () => void;
  /** Accessible name, in the user's language. */
  label: string;
  /** id of the one-line hint under the button. */
  describedBy?: string;
  /** "hero": the big centre button; "compact": the small one inside the sheet. */
  size?: "hero" | "compact";
  disabled?: boolean;
  /** The ring around the hero button, so the screen can grow it with the voice. */
  ringRef?: RefObject<HTMLSpanElement | null>;
  /** Set to true while a finger is on the button. */
  heldRef?: RefObject<boolean>;
}

/**
 * The mic, with two ways to use it:
 * - hold-to-talk: press, speak, release (a press of >= HOLD_THRESHOLD_MS)
 * - tap-to-start / tap-to-stop: a short tap starts, the next tap stops
 * Keyboard and screen readers use the native button click (Space / Enter) as a toggle.
 * While listening it pulses (off under reduced motion) and shows a stop square.
 */
export default function MicButton({
  state,
  unavailable = false,
  onStart,
  onStop,
  label,
  describedBy,
  size = "hero",
  disabled = false,
  ringRef,
  heldRef,
}: MicButtonProps) {
  // Set while a press that started listening is in progress; null otherwise.
  const pressStart = useRef<number | null>(null);
  const active = state === "starting" || state === "listening";

  const endPress = (heldMs: number | null) => {
    const startedAt = pressStart.current;
    pressStart.current = null;
    if (heldRef) heldRef.current = false;
    if (startedAt === null) return;
    // Interrupted presses (heldMs null) and long presses stop and send what was heard.
    if (heldMs === null || pressOutcome(heldMs) === "hold") onStop();
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || state === "finishing" || disabled) return;
    event.preventDefault(); // no text selection or focus-steal on long press
    try {
      // Keep receiving pointerup even if the finger slides off the button.
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Not supported: pointerleave below covers it.
    }
    if (active) {
      pressStart.current = null;
      onStop(); // second tap of tap-to-start / tap-to-stop
      return;
    }
    pressStart.current = event.timeStamp;
    if (heldRef) heldRef.current = true;
    onStart();
  };

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (pressStart.current !== null) endPress(event.timeStamp - pressStart.current);
  };

  // The browser took the gesture away (scroll, permission prompt, call): stop and send.
  const handlePointerCancel = () => endPress(null);

  const handlePointerLeave = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) endPress(null);
  };

  // Pointer clicks are handled above. A click with detail 0 comes from the keyboard
  // (Space/Enter) or a screen reader, so treat it as a toggle.
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail !== 0 || state === "finishing") return;
    if (active) onStop();
    else onStart();
  };

  // Holding Enter repeats clicks; one toggle per key press is enough.
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
  };

  const hero = size === "hero";
  const look = active
    ? "bg-white text-gk-ink animate-gk-pulse"
    : unavailable
      ? "bg-gk-raised text-gk-subtle"
      : "bg-gk-text text-gk-ink hover:bg-white";

  const button = (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      aria-busy={state === "starting" || state === "finishing"}
      aria-describedby={describedBy}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      onLostPointerCapture={handlePointerCancel}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      style={{ touchAction: "none", WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
      // data-state / gk-mic: the bahi look's marigold mic, red ring and dotted "finishing" ring (globals.css).
      data-state={state}
      data-unavailable={unavailable}
      className={[
        "gk-mic relative flex shrink-0 select-none flex-col items-center justify-center rounded-full",
        "transition-[transform,background-color] duration-200 ease-gk-spring active:scale-95 disabled:opacity-40",
        hero ? "gk-mic-hero size-40 shadow-[0_20px_60px_rgb(0_0_0/0.55)]" : "size-14 shadow-gk-soft",
        look,
        state === "finishing" ? "cursor-wait opacity-80" : "cursor-pointer",
        active && hero ? "scale-105" : "",
      ].join(" ")}
    >
      <Icon name={active ? "stop" : "mic"} size={hero ? 64 : 26} strokeWidth={hero ? 1.6 : 2} />
      {hero && state === "listening" && <ListenSeconds />}
    </button>
  );

  if (!hero) return button;
  // Two soft rings around the hero button, so it reads as the one thing to press.
  return (
    <div className="relative flex items-center justify-center p-7">
      <span aria-hidden className="absolute inset-0 rounded-full bg-gk-surface/60" />
      <span
        ref={ringRef}
        aria-hidden
        className="gk-hairline absolute inset-3.5 rounded-full bg-gk-surface ring-1 ring-white/5 transition-transform duration-100 motion-reduce:transition-none"
      />
      {button}
    </div>
  );
}

/**
 * Seconds since listening began ("0:07"), shown inside the hero mic in the bahi
 * look only (hidden by CSS in classic). Mounted when listening starts, so it starts at 0.
 */
function ListenSeconds() {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSecs(Math.floor((Date.now() - start) / 1000)), 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <span aria-hidden className="gk-mic-secs mt-1 text-callout font-semibold tabular-nums" dir="ltr">
      {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
    </span>
  );
}
