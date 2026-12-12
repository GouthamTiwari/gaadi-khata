import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { DICTS, LANG_COOKIE, parseLang, t } from "@/lib/i18n";
import { LangProvider } from "@/lib/i18n/LangProvider";
import { DEFAULT_LANG, dirFor } from "@/lib/langs";
import { parseLook, THEME_COLOR, UI_COOKIE } from "@/lib/ui/look";
import "@fontsource-variable/anek-latin/index.css";
import "@fontsource-variable/anek-devanagari/index.css";
import "@fontsource-variable/anek-telugu/index.css";
import "./globals.css";

/** The language picked on this device (cookie set by LangProvider), or null before the first pick. */
async function cookieLang() {
  const store = await cookies();
  return parseLang(store.get(LANG_COOKIE)?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const lang = (await cookieLang()) ?? "en";
  return {
    title: { default: t("app.name", lang), template: `%s · ${t("app.name", lang)}` },
    description: t("app.tagline", lang),
  };
}

/** The look picked on this device (gk_ui cookie: classic or bahi). */
async function cookieLook() {
  const store = await cookies();
  return parseLook(store.get(UI_COOKIE)?.value);
}

export async function generateViewport(): Promise<Viewport> {
  return {
    width: "device-width",
    initialScale: 1,
    // Lets the tab bar and sheets pad for the iPhone home indicator (env(safe-area-inset-bottom)).
    viewportFit: "cover",
    themeColor: THEME_COLOR[await cookieLook()],
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const chosen = await cookieLang();
  const lang = chosen ?? DEFAULT_LANG;
  const look = await cookieLook();
  return (
    // LangProvider updates lang/dir on the client when the user switches language.
    <html lang={lang} dir={dirFor(lang)} data-ui={look} suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <LangProvider initial={chosen} dict={DICTS[lang]}>{children}</LangProvider>
      </body>
    </html>
  );
}
