"use client";

import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { pressOutcome } from "@/lib/speech/stt";

export type MicState = "idle" | "starting" | "listening" | "finishing";

interface MicButtonProps {
  state: MicState;
  /** Voice is not available here; the button still explains why when pressed. */
  unavailable?: boolean;
  onStart: () => void;
  onStop: () => void;
}

const CAPTIONS: Record<MicState, string> = {
  idle: "Hold to talk, or tap to start / दबाकर बोलिए या एक बार दबाइए",
  starting: "Opening mic… / माइक खुल रहा है…",
  listening: "Listening: release or tap to stop / सुन रहे हैं: छोड़िए या दबाकर रोकिए",
  finishing: "Getting your words… / शब्द समझ रहे हैं…",
};

const UNAVAILABLE_CAPTION = "Voice not available, type below / आवाज़ उपलब्ध नहीं, नीचे लिखिए";

/**
 * One big mic (~96 px) with two ways to use it:
 * - hold-to-talk: press, speak, release (a press of >= HOLD_THRESHOLD_MS)
 * - tap-to-start / tap-to-stop: a short tap starts, the next tap stops
 * Keyboard and screen readers use the native button click (Space / Enter) as a toggle.
 */
export default function MicButton({ state, unavailable = false, onStart, onStop }: MicButtonProps) {
  // Set while a press that started listening is in progress; null otherwise.
  const pressStart = useRef<number | null>(null);
  const active = state === "starting" || state === "listening";

  const endPress = (heldMs: number | null) => {
    const startedAt = pressStart.current;
    pressStart.current = null;
    if (startedAt === null) return;
    // Interrupted presses (heldMs null) and long presses stop and send what was heard.
    if (heldMs === null || pressOutcome(heldMs) === "hold") onStop();
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || state === "finishing") return;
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

  const caption = unavailable && state === "idle" ? UNAVAILABLE_CAPTION : CAPTIONS[state];

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        aria-pressed={active}
        aria-label="Microphone / माइक"
        aria-busy={state === "starting" || state === "finishing"}
        aria-describedby="mic-caption"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onLostPointerCapture={handlePointerCancel}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onContextMenu={(event) => event.preventDefault()}
        style={{ touchAction: "none", WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
        className={[
          "relative flex h-24 w-24 select-none items-center justify-center rounded-full shadow-lg",
          "focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 focus-visible:ring-offset-2",
          active
            ? "bg-red-700 text-white"
            : unavailable
              ? "bg-neutral-400 text-white"
              : "bg-neutral-900 text-white active:bg-neutral-700",
          state === "finishing" ? "cursor-wait opacity-80" : "cursor-pointer",
        ].join(" ")}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full ring-4 ring-red-300 motion-safe:animate-ping"
          />
        )}
        <MicIcon />
      </button>
      <p id="mic-caption" className="max-w-xs text-center text-base font-medium text-neutral-900">
        {caption}
      </p>
    </div>
  );
}

function MicIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="relative h-11 w-11" fill="currentColor">
      <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Z" />
      <path d="M18 11a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.91V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-2.09A6 6 0 0 0 18 11Z" />
    </svg>
  );
}
