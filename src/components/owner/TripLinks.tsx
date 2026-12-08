// Two ways to take a trip's account further: its sheet, and WhatsApp with the
// account already written in the driver's language.

import { ButtonLink, buttonClasses, Icon } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";

/** A little tighter on a phone, so both fit on one line. */
const SNUG = "max-sm:!px-3 max-sm:!text-callout";

export function WhatsAppLink({ tripId }: { tripId: number }) {
  const { t } = useLang();
  return (
    // A plain link: the page it opens is not one of the app's own.
    <a
      href={`/api/owner/trips/${tripId}/whatsapp`}
      target="_blank"
      rel="noreferrer"
      className={buttonClasses({ variant: "secondary", size: "md", className: SNUG })}
    >
      <Icon name="chat" size={20} />
      <span>{t("wa.send")}</span>
    </a>
  );
}

export default function TripLinks({ tripId }: { tripId: number }) {
  const { t } = useLang();
  return (
    <div className="flex flex-wrap gap-2">
      <ButtonLink href={`/owner/reports/trip/${tripId}`} variant="secondary" size="md" icon="paper" className={SNUG}>
        {t("sheet.title")}
      </ButtonLink>
      <WhatsAppLink tripId={tripId} />
    </div>
  );
}
