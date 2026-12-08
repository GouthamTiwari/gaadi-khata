"use client";

// The signed delivery slip: the driver photographs it, looks at the picture and
// sends it to the trip. The owner can then bill the customer without waiting for
// the paper to come home.

import { useEffect, useState } from "react";
import { Button, CameraButton, FieldError, Icon, Panel, SectionLabel } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import type { MsgKey } from "@/lib/i18n/core";
import { shrinkPhoto } from "@/lib/photo";

/** Same limit as the server (MAX_TRIP_PHOTOS in repo-live.ts). */
const MAX_PHOTOS = 6;

interface DeliverySlipProps {
  tripId: number;
  count: number;
  isSample: boolean;
  onSent: () => void;
}

export default function DeliverySlip({ tripId, count, isSample, onSent }: DeliverySlipProps) {
  const { t } = useLang();
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  const url = photo?.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  async function take(file: File) {
    setError(null);
    const blob = await shrinkPhoto(file);
    if (blob) setPhoto({ blob, url: URL.createObjectURL(blob) });
    else setError("photo.failed");
  }

  async function send() {
    if (!photo) return;
    setSending(true);
    setError(null);
    const form = new FormData();
    form.append("photo", photo.blob, "slip.jpg");
    form.append("tripId", String(tripId));
    const status = await fetch("/api/driver/slip", { method: "POST", body: form }).then(
      (r) => r.status,
      () => 0,
    );
    setSending(false);
    if (status === 201) {
      setPhoto(null);
      onSent();
    } else {
      setError(status === 0 ? "err.network" : status === 409 ? "empty.tripClosed" : "err.server");
    }
  }

  const full = count >= MAX_PHOTOS;
  return (
    <Panel aria-labelledby="slip-title" className="mt-3 flex flex-col gap-3">
      <SectionLabel
        id="slip-title"
        trailing={
          count > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-callout text-gk-green">
              <Icon name="check" size={16} strokeWidth={2.4} />
              {t("pod.count", { count })}
            </span>
          ) : undefined
        }
      >
        {t("pod.title")}
      </SectionLabel>
      <p className="text-callout text-gk-subtle">{t(full ? "pod.full" : "pod.hint")}</p>
      {isSample && !full && <p className="text-caption text-gk-yellow">{t("photo.sample")}</p>}
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- a picture that only exists in this tab
        <img src={photo.url} alt={t("pod.title")} className="max-h-80 w-full rounded-[14px] bg-gk-raised object-contain" />
      )}
      {error && (
        <div role="alert">
          <FieldError>{t(error)}</FieldError>
        </div>
      )}
      {!full &&
        (photo ? (
          <div className="grid grid-cols-2 gap-3">
            <CameraButton variant="secondary" size="lg" onFile={(f) => void take(f)}>
              {t("photo.retake")}
            </CameraButton>
            <Button icon="check" loading={sending} loadingLabel={t("entry.saving")} onClick={() => void send()}>
              {t("common.send")}
            </Button>
          </div>
        ) : (
          <CameraButton variant="secondary" size="lg" fullWidth onFile={(f) => void take(f)}>
            {t("pod.take")}
          </CameraButton>
        ))}
    </Panel>
  );
}
