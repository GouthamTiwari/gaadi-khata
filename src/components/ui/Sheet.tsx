"use client";

// Bottom sheet on a frosted material, built on the native <dialog> element so
// focus trapping, Escape-to-close and the backdrop come from the browser.
//   modal (default): showModal(), page behind is inert, tap the backdrop to close.
//   modal={false}:   show(), docked at the bottom, page stays usable
//                    (Task 18: the driver's entry cards and confirm bar).

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** Accessible name for the close button, in the user's language. Omit to hide the button. */
  closeLabel?: string;
  modal?: boolean;
  children: ReactNode;
  className?: string;
}

export function Sheet({ open, onClose, title, closeLabel, modal = true, children, className = "" }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (modal) dialog.showModal();
      else dialog.show();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, modal]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={title ? titleId : undefined}
      // Escape (or a close request) — let the parent decide, so `open` stays the source of truth.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A click that lands on the <dialog> itself (not its panel) is a click on the backdrop.
      onClick={(e) => {
        if (modal && e.target === e.currentTarget) onClose();
      }}
      className={[
        "gk-sheet fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-lg max-h-[90dvh] overflow-y-auto",
        "rounded-t-gk-sheet border-0 bg-gk-surface/80 p-0 text-gk-text backdrop-blur-[20px] backdrop-saturate-150",
        "gk-sheet-shadow shadow-[0_-10px_40px_rgb(0_0_0/0.45)] open:animate-gk-sheet-in",
        modal ? "" : "z-40",
        className,
      ].join(" ")}
    >
      <div className="px-4 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-2 sm:px-6">
        <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-gk-muted" />
        {(title || closeLabel) && (
          <div className="mb-3 flex items-center gap-3">
            {title && (
              <h2 id={titleId} className="min-w-0 flex-1 text-title2 font-semibold">
                {title}
              </h2>
            )}
            {closeLabel && (
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="-me-2 ms-auto inline-flex size-12 items-center justify-center rounded-full text-gk-subtle hover:bg-gk-raised"
              >
                <span className="inline-flex size-8 items-center justify-center rounded-full bg-gk-raised">
                  <Icon name="xmark" size={18} strokeWidth={2.2} />
                </span>
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}
