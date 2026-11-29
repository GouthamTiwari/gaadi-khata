// The ten languages, each in its own script, as one grouped list.

import { APP_LANGS, type AppLang } from "@/lib/langs";
import { ListGroup, ListRow } from "./ListRow";

export function LanguageList({ value, onPick, header }: { value: AppLang | null; onPick: (lang: AppLang) => void; header?: string }) {
  return (
    <ListGroup header={header}>
      {APP_LANGS.map((l) => (
        <ListRow
          key={l.code}
          label={<span dir={l.rtl ? "rtl" : "ltr"}>{l.name}</span>}
          lang={l.code}
          selected={value === l.code}
          onClick={() => onPick(l.code)}
        />
      ))}
    </ListGroup>
  );
}
