"use client";

// "Ask your khata": the owner asks a question out loud (or taps, or types one)
// and hears the answer from the ledger, with a small card that shows the number
// and what it is made of. Nothing here changes the ledger.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import MicButton from "@/components/driver/MicButton";
import { NOTICE_KEY } from "@/components/driver/labels";
import { Button, Chip, FieldError, Icon, Panel, SectionLabel, Spinner } from "@/components/ui";
import { api } from "@/components/ui/api";
import type { Answer, AskResult } from "@/lib/ask/answer";
import { PERIOD_KEY, PERIODS, type Question } from "@/lib/ask/types";
import { useLang } from "@/lib/i18n/LangProvider";
import type { MsgKey } from "@/lib/i18n/core";
import { speakNatural } from "@/lib/speech/natural";
import { cancelSpeech } from "@/lib/speech/tts";
import { useListen } from "@/lib/speech/useListen";
import type { BhaadaInput } from "@/lib/bhaada";
import { BhaadaCard, BhaadaForm } from "./BhaadaCheck";
import { EntrySheet } from "./EntryDetail";
import { useOwner } from "./OwnerContext";

const ANY: Question = { topic: "spend", category: null, payment: null, doc: null, period: "month", truckId: null, driverId: null };
/** One tap each, for a noisy place and to show what can be asked. */
const QUICK: { question: Question; keys: MsgKey[] }[] = [
  { question: { ...ANY, period: "today" }, keys: ["owner.spentToday"] },
  { question: { ...ANY, category: "diesel" }, keys: ["cat.diesel", "when.month"] },
  { question: { ...ANY, topic: "cash" }, keys: ["owner.cashWithDriver"] },
  { question: { ...ANY, topic: "earning" }, keys: ["report.earning", "when.month"] },
  { question: { ...ANY, topic: "check" }, keys: ["dash.toCheck"] },
];

/** Topics where another period is a sensible next question. */
const HAS_PERIOD: readonly Question["topic"][] = ["spend", "freight", "earning"];

export default function AskPanel() {
  const { t, lang } = useLang();
  const [heard, setHeard] = useState<string | null>(null);
  const [result, setResult] = useState<AskResult | null>(null);
  const [problem, setProblem] = useState<MsgKey | null>(null);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [bhaadaOpen, setBhaadaOpen] = useState(false);
  // A late answer to an earlier question is ignored.
  const run = useRef(0);
  const held = useRef(false);
  // Leaving the page: stop talking, and say nothing when a late answer arrives.
  useEffect(
    () => () => {
      run.current += 1;
      cancelSpeech();
    },
    [],
  );

  const send = useCallback(
    async (ask: { text: string } | { question: Question } | { bhaada: BhaadaInput }) => {
      const id = ++run.current;
      cancelSpeech();
      setHeard("text" in ask ? ask.text : null);
      if ("bhaada" in ask) setBhaadaOpen(false);
      setProblem(null);
      setLoading(true);
      const res = await api<AskResult>("/api/owner/ask", "POST", { ...ask, lang });
      if (id !== run.current) return;
      setLoading(false);
      if (!res.data) {
        setResult(null);
        setProblem(res.status === 0 ? "err.network" : "err.server");
        return;
      }
      setResult(res.data);
      void speakNatural(res.data.speech, lang);
    },
    [lang],
  );

  const onText = useCallback((said: string) => void send({ text: said }), [send]);
  const onMiss = useCallback((kind: keyof typeof NOTICE_KEY) => {
    setResult(null);
    setHeard(null);
    setProblem(NOTICE_KEY[kind]);
  }, []);
  const { state, live, start, stop } = useListen(lang, { onText, onMiss }, held);
  // While the mic is open, an answer spoken aloud would be heard as the next question.
  const listening = state !== "idle";

  const listen = () => {
    run.current += 1;
    setLoading(false);
    cancelSpeech();
    start();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (!question || listening) return;
    setText("");
    void send({ text: question });
  };

  const hint =
    state === "listening" ? live || t("mic.listening") : state === "starting" ? t("mic.starting") : state === "finishing" ? t("mic.thinking") : t("ask.hint");
  return (
    <Panel aria-labelledby="owner-ask" className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <MicButton size="compact" state={state} onStart={listen} onStop={stop} label={t("ask.title")} describedBy="ask-hint" heldRef={held} disabled={loading} />
        <div className="min-w-0 flex-1">
          <SectionLabel id="owner-ask">{t("ask.title")}</SectionLabel>
          <p id="ask-hint" className={`break-words text-callout ${state === "listening" && live ? "text-gk-text" : "text-gk-subtle"}`}>
            {hint}
          </p>
        </div>
      </div>

      <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
        {heard && <p className="break-words text-callout text-gk-subtle">“{heard}”</p>}
        {loading && <Spinner size={22} label={t("mic.thinking")} />}
        {problem && !loading && (
          <div role="alert">
            <FieldError>{t(problem)}</FieldError>
          </div>
        )}
        {result && !loading && !problem && <ResultCard result={result} disabled={listening} onAsk={(question) => void send({ question })} />}
      </div>

      {bhaadaOpen && <BhaadaForm disabled={loading || listening} onCheck={(bhaada) => void send({ bhaada })} onClose={() => setBhaadaOpen(false)} />}

      <div role="group" aria-label={t("ask.title")} className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&>*]:shrink-0">
        <Chip selected={bhaadaOpen} disabled={listening} onClick={() => setBhaadaOpen((open) => !open)}>
          {t("bhaada.title")}
        </Chip>
        {QUICK.map(({ question, keys }) => (
          <Chip key={keys.join()} selected={false} disabled={listening} onClick={() => void send({ question })}>
            {keys.map((k) => t(k)).join(" · ")}
          </Chip>
        ))}
      </div>

      <form onSubmit={submit} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          aria-label={t("ask.placeholder")}
          placeholder={t("ask.placeholder")}
          className="min-h-12 min-w-0 flex-1 rounded-[14px] bg-gk-raised/60 px-4 text-body outline-none ring-2 ring-transparent placeholder:text-gk-subtle/80 focus:ring-gk-subtle"
        />
        <Button type="submit" variant="secondary" size="md" disabled={!text.trim() || loading || listening}>
          {t("common.send")}
        </Button>
      </form>
    </Panel>
  );
}

interface CardProps {
  /** The mic is open: nothing may speak now. */
  disabled: boolean;
  onAsk: (question: Question) => void;
}

function ResultCard({ result, disabled, onAsk }: CardProps & { result: AskResult }) {
  const { t } = useLang();
  if (result.status === "unknown") return <p className="text-body text-gk-text">{result.hint ?? t("ask.unknown")}</p>;
  if (result.status === "bhaada") return <BhaadaCard answer={result} disabled={disabled} />;
  if (result.status === "which") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-body font-semibold">{t("ask.which")}</p>
        <div className="flex flex-wrap gap-2">
          {result.options.map((o) => (
            <Chip key={JSON.stringify(o.question)} selected={false} disabled={disabled} onClick={() => onAsk(o.question)}>
              <bdi>{o.label}</bdi>
            </Chip>
          ))}
        </div>
      </div>
    );
  }
  return <AnswerCard answer={result} disabled={disabled} onAsk={onAsk} />;
}

function AnswerCard({ answer, disabled, onAsk }: CardProps & { answer: Answer }) {
  const { t, lang } = useLang();
  const { setTruckFilter } = useOwner();
  const { question } = answer;
  const [openId, setOpenId] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-3 rounded-[18px] bg-gk-raised/50 p-4 motion-safe:animate-gk-fade-in" data-testid="ask-answer">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {answer.about && <p className="text-callout text-gk-subtle">{answer.about}</p>}
          <p className="text-callout font-medium">{answer.label}</p>
          <p className="break-words text-title font-semibold tabular-nums">{answer.headline}</p>
          {answer.note && <p className="text-callout text-gk-subtle">{answer.note}</p>}
        </div>
        <button
          type="button"
          aria-label={t("ask.again")}
          disabled={disabled}
          onClick={() => void speakNatural(answer.speech, lang)}
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-gk-raised text-gk-text"
        >
          <Icon name="speaker" size={20} />
        </button>
      </div>
      {answer.rows.length > 0 && (
        <dl className="flex flex-col">
          {answer.rows.map((r, i) =>
            r.entryId !== undefined ? (
              // One entry: the whole row opens it in full.
              <div key={i} className="border-t border-gk-text/[0.08]">
                <dt className="sr-only">{r.label}</dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => setOpenId(r.entryId!)}
                    className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-[12px] px-2 py-2 text-start text-callout transition-colors hover:bg-gk-raised/60"
                  >
                    <span className="min-w-0 break-words text-gk-subtle">{r.label}</span>
                    <span className="flex shrink-0 items-center gap-1 font-semibold tabular-nums">
                      {r.value}
                      <Icon name="chevron" size={15} className="text-gk-muted" />
                    </span>
                  </button>
                </dd>
              </div>
            ) : (
              <div key={i} className="flex justify-between gap-4 border-t border-gk-text/[0.08] py-2 text-callout">
                <dt className="min-w-0 break-words text-gk-subtle">{r.label}</dt>
                <dd className="text-end font-semibold tabular-nums">{r.value}</dd>
              </div>
            ),
          )}
        </dl>
      )}
      {HAS_PERIOD.includes(question.topic) && (
        <div role="group" aria-label={t("report.period")} className="flex flex-wrap gap-2">
          {PERIODS.map((period) => (
            <Chip key={period} selected={question.period === period} disabled={disabled} onClick={() => onAsk({ ...question, period })}>
              {t(PERIOD_KEY[period])}
            </Chip>
          ))}
        </div>
      )}
      <EntrySheet entryId={openId} onClose={() => setOpenId(null)} />
      {answer.href && answer.href !== "/owner" && (
        <Link
          href={answer.href}
          // The ledger opens on the truck that was asked about.
          onClick={() => setTruckFilter(question.truckId)}
          className="inline-flex min-h-12 items-center gap-1 self-start text-callout text-gk-sky hover:underline">
          {t("ask.details")}
          <Icon name="chevron" size={15} />
        </Link>
      )}
    </div>
  );
}
