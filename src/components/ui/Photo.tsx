"use client";

// Taking and looking at photos: a button that opens the phone's camera, and a
// thumbnail that opens the whole picture.

import { useId, useRef, type ReactNode } from "react";
import { useLang } from "@/lib/i18n/LangProvider";
import { buttonClasses, type ButtonStyleOptions } from "./Button";
import { Icon } from "./Icon";

interface CameraButtonProps extends ButtonStyleOptions {
  onFile: (file: File) => void;
  /** The tap itself, before the camera covers the page. */
  onOpen?: () => void;
  children: ReactNode;
}

/** Opens the back camera on a phone, a file picker on a laptop. */
export function CameraButton({ onFile, onOpen, children, ...look }: CameraButtonProps) {
  const id = useId();
  return (
    <>
      <input
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        className="peer sr-only"
        onClick={onOpen}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same photo can be picked again
          if (file) onFile(file);
        }}
      />
      <label htmlFor={id} className={`${buttonClasses(look)} cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-gk-subtle`}>
        <Icon name="camera" size={22} />
        <span>{children}</span>
      </label>
    </>
  );
}

/** A small picture; tap it for the whole one. */
export function PhotoThumb({ src, label, className = "size-20" }: { src: string; label: string; className?: string }) {
  const { t } = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={() => dialog.current?.showModal()}
        className={`shrink-0 overflow-hidden rounded-[14px] bg-gk-raised ring-1 ring-inset ring-white/10 gk-hairline ${className}`}
      >
        {/* Private pictures behind the sign-in: Next's image service has no session, so it cannot load them. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="size-full object-cover" />
      </button>
      <dialog
        ref={dialog}
        aria-label={label}
        onClick={() => dialog.current?.close()}
        className="m-auto max-h-dvh max-w-[100vw] bg-transparent p-3 backdrop:bg-black/85"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={label} loading="lazy" className="max-h-[calc(100dvh-5.5rem)] max-w-full rounded-[14px] object-contain" />
        <button type="button" className={buttonClasses({ variant: "secondary", size: "md", className: "mx-auto mt-3 flex" })}>
          {t("common.close")}
        </button>
      </dialog>
    </>
  );
}
