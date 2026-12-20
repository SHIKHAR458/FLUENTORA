import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  AudioLines,
  ArrowLeft,
  Check,
  Clock,
  Gauge,
  Loader2,
  SpellCheck,
  Sparkles,
} from "lucide-react";

import {
  PRONUNCIATION_ENABLED,
  recordingTranscript,
  type RecordingTranscript,
  runFluency,
  runGrammar,
  runPronunciation,
  runVocabulary,
  summarizeError,
  type ErrorSummary,
  type FluencyAnalysis,
  type GrammarAnalysis,
  type PronunciationAnalysis,
  type VocabularyAnalysis,
} from "@/lib/api";
import { Brand } from "@/components/Brand";
import { sampleFluency, sampleGrammar, sampleVocabulary } from "@/lib/sampleReport";
import { formatDuration, formatWait } from "@/lib/format";

export const Route = createFileRoute("/insights")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { session?: string | undefined; recording?: boolean } => ({
    session: typeof search["session"] === "string" ? (search["session"] as string) : undefined,
    ...(search["recording"] === true && { recording: true }),
  }),
  head: () => ({
    meta: [
      { title: "Session report — grammar, vocabulary & fluency | FLUENTORA" },
      {
        name: "description",
        content:
          "Your FLUENTORA session report: explore your speaking pace, sentence corrections, and word choices.",
      },
      {
        property: "og:title",
        content: "Session report — grammar, vocabulary & fluency | FLUENTORA",
      },
      {
        property: "og:description",
        content: "Grammar and vocabulary coaching from your latest voice session.",
      },
    ],
  }),
  component: Insights,
});

function Insights() {
  const { session, recording } = Route.useSearch();

  return (
    <Report
      key={(session || "preview") + String(recording)}
      session={session || undefined}
      recording={!!session && !!recording}
    />
  );
}
function Report({ session, recording }: { session: string | undefined; recording: boolean }) {
  const showPronunciation = !!session && !recording && PRONUNCIATION_ENABLED;
  const [transcript, setTranscript] = useState<RecordingTranscript | null>(null);
  const [fileName, setFileName] = useState("");
  const [grammar, setGrammar] = useState<GrammarAnalysis | null>(session ? null : sampleGrammar);
  const [vocabulary, setVocabulary] = useState<VocabularyAnalysis | null>(
    session ? null : sampleVocabulary,
  );
  const [fluency, setFluency] = useState<FluencyAnalysis | null>(session ? null : sampleFluency);
  const [pronunciation, setPronunciation] = useState<PronunciationAnalysis | null>(null);

  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<ErrorSummary | null>(null);
  const [pronRunning, setPronRunning] = useState(false);
  const [pronError, setPronError] = useState<ErrorSummary | null>(null);

  // Run in sequence rather than in parallel: each one is a provider call, and
  // a failure part-way through should leave the finished sections on screen.
  useEffect(() => {
    if (!session) return;
    let cancelled = false;

    (async () => {
      try {
        if (recording) {
          setProgress("Loading transcript…");
          const data = await recordingTranscript(session);
          if (cancelled) return;
          setTranscript(data);
          try {
            setFileName(sessionStorage.getItem("recording-" + session) ?? "");
          } catch {
            /* Shared or private tab. */
          }
        }
        setProgress("Measuring fluency from your speech timings…");
        const fluencyResult = await runFluency(session, recording);
        if (cancelled) return;
        setFluency(fluencyResult);

        setProgress("Checking grammar…");
        const grammarResult = await runGrammar(session, recording);
        if (cancelled) return;
        setGrammar(grammarResult);

        setProgress("Reviewing word choice…");
        const vocabularyResult = await runVocabulary(session, recording);
        if (cancelled) return;
        setVocabulary(vocabularyResult);
      } catch (cause) {
        if (!cancelled) setError(summarizeError(cause));
      } finally {
        if (!cancelled) setProgress(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session, recording]);

  const analysePronunciation = useCallback(async () => {
    if (!session) return;
    setPronRunning(true);
    setPronError(null);
    try {
      setPronunciation(await runPronunciation(session));
    } catch (cause) {
      setPronError(summarizeError(cause));
    } finally {
      setPronRunning(false);
    }
  }, [session]);

  return (
    <Shell>
      <section>
        <h1>
          {recording ? "Your recording" : session ? "Your session" : "Sample"} <em>report</em>
        </h1>
        <p className="mt-3 text-muted-foreground">
          {recording && transcript
            ? [
                fileName,
                formatDuration(transcript.duration_seconds),
                (grammar?.words_analyzed ??
                  transcript.entries
                    .map((e) => e.text)
                    .join(" ")
                    .trim()
                    .split(/\s+/).length) + " words",
              ]
                .filter(Boolean)
                .join(" · ")
            : !session
              ? "An example conversation about a summer trip to Kerala. These scores are illustrative."
              : fluency
                ? `${fluency.timed_words} words spoken over ${Math.round(fluency.analyzed_seconds)} seconds of speech.`
                : error
                  ? "Your report could not be loaded."
                  : recording
                    ? "Reading your recording…"
                    : "Reading your conversation back…"}
        </p>

        {progress && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {progress}
          </p>
        )}
        {error && <ErrorBanner error={error} className="mt-4" />}

        <div className={showPronunciation ? "score-grid with-pronunciation" : "score-grid"}>
          <Stat
            label="Fluency"
            value={fluency?.fluency_score ?? null}
            caption={
              fluency
                ? `${Math.round(fluency.speaking_rate_wpm)} wpm · ${fluency.pause_count} pauses`
                : "…"
            }
          />
          <Stat
            tone="violet"
            label="Grammar"
            value={grammar?.grammar_score ?? null}
            caption={
              grammar
                ? `${grammar.issue_count} ${grammar.issue_count === 1 ? "pattern" : "patterns"} to fix`
                : "…"
            }
          />
          <Stat
            tone="blue"
            label="Vocabulary"
            value={vocabulary?.vocabulary_score ?? null}
            caption={
              vocabulary
                ? `${vocabulary.unique_words} unique words · ${vocabulary.lexical_diversity.toFixed(2)} diversity`
                : "…"
            }
          />
          {showPronunciation && (
            <Stat
              tone="pink"
              label="Pronunciation"
              value={pronunciation?.pronunciation_score ?? null}
              caption={
                pronunciation ? `${pronunciation.issue_count} sounds flagged` : "Not run yet"
              }
            />
          )}
        </div>
      </section>

      {recording && transcript && (
        <section>
          <h2 className="report-heading">
            <AudioLines />
            Recording transcript
          </h2>
          <div className="surface recording-transcript" tabIndex={0}>
            {transcript.entries.map((entry, index) => (
              <p key={index}>{entry.text}</p>
            ))}
          </div>
        </section>
      )}
      {grammar && (
        <section>
          <h2 className="report-heading">
            <SpellCheck /> Grammar improvements
          </h2>
          {grammar.issues.length === 0 ? (
            <p className="mt-6 text-muted-foreground">
              No grammar issues were found in what you said.
            </p>
          ) : (
            <div className="feedback-grid">
              {grammar.issues.map((issue) => (
                <article key={issue.id} className="surface">
                  <span className="feedback-tag">{readable(issue.category)}</span>
                  <p className="mt-4 text-muted-foreground line-through decoration-destructive/60">
                    {issue.original}
                  </p>
                  <p className="mt-2 flex items-start gap-2 text-[1.15em] leading-snug">
                    <Check className="mt-[.2em] size-[1em] shrink-0 text-accent" />
                    <span>{issue.corrected}</span>
                  </p>
                  <p className="mt-3 leading-relaxed text-muted-foreground">{issue.explanation}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {vocabulary && (
        <section>
          <h2 className="report-heading">
            <Sparkles /> Word choice
          </h2>
          {vocabulary.issues.length === 0 ? (
            <p className="mt-6 text-muted-foreground">
              Nothing repetitive or overly basic stood out.
            </p>
          ) : (
            <div className="feedback-grid">
              {vocabulary.issues.map((issue) => (
                <article key={issue.id} className="surface">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[1.4em]">{issue.text}</h3>
                    <span className="shrink-0 text-muted-foreground">×{issue.occurrences}</span>
                  </div>
                  <span className="feedback-tag mt-3">{readable(issue.type)}</span>
                  <p className="mt-4 leading-relaxed text-muted-foreground">“{issue.example}”</p>
                  {issue.suggestions.length > 0 && (
                    <p className="mt-4 rounded-xl bg-secondary px-4 py-3">
                      Try {issue.suggestions.join(" · ")}
                    </p>
                  )}
                  {issue.explanation && (
                    <p className="mt-3 leading-relaxed text-muted-foreground">
                      {issue.explanation}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {fluency && (
        <section>
          <h2 className="report-heading">
            <Gauge /> How you spoke
          </h2>
          {fluency.note && <p className="mt-4 text-muted-foreground">{fluency.note}</p>}
          <div className="metric-grid">
            <Metric label="Speaking rate" value={`${Math.round(fluency.speaking_rate_wpm)} wpm`} />
            <Metric
              label="Articulation rate"
              value={`${Math.round(fluency.articulation_rate_wpm)} wpm`}
            />
            <Metric
              label="Pauses"
              value={`${fluency.pause_count} (${fluency.long_pause_count} long)`}
            />
            <Metric label="Fillers" value={String(fluency.filler_count)} />
          </div>
          {fluency.findings.length > 0 && (
            <div className="feedback-grid">
              {fluency.findings.map((finding) => (
                <div key={finding.id} className="surface flex flex-wrap items-baseline gap-3">
                  <span className="feedback-tag">{readable(finding.type)}</span>
                  <span className="font-medium">{finding.text}</span>
                  <span className="text-muted-foreground">×{finding.occurrences}</span>
                  {finding.detail && (
                    <span className="text-muted-foreground">{finding.detail}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showPronunciation && (
        <section>
          <h2 className="report-heading">
            <AudioLines /> Phonetic improvements
          </h2>

          {!pronunciation && (
            <div className="surface mt-6">
              <p className="max-w-[78ch] leading-relaxed text-muted-foreground">
                Pronunciation is measured by running a phoneme model over your recorded audio. It is
                by far the slowest step — expect 60–100 seconds on the first run while the model
                loads, and roughly 1.5× the length of your speech after that. Everything above is
                already complete, so run this only when you want it.
              </p>
              <button
                onClick={() => void analysePronunciation()}
                disabled={pronRunning}
                className="action-button mt-6 disabled:opacity-60"
              >
                {pronRunning ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Listening to your phonemes…
                  </>
                ) : (
                  <>
                    <AudioLines className="size-4" /> Analyse pronunciation
                  </>
                )}
              </button>
              {pronError && <ErrorBanner error={pronError} className="mt-4" />}
            </div>
          )}

          {pronunciation && (
            <>
              {pronunciation.note && (
                <p className="mt-4 leading-relaxed text-muted-foreground">{pronunciation.note}</p>
              )}
              {pronunciation.issues.length > 0 && (
                <div className="feedback-grid">
                  {pronunciation.issues.map((issue) => (
                    <article key={issue.id} className="surface flex flex-col">
                      <div className="flex items-baseline justify-between">
                        <h3 className="font-mono text-[1.4em]">/{issue.expected_phoneme}/</h3>
                        <span className="font-mono text-[.9em] text-accent">
                          heard /{issue.detected_phoneme}/
                        </span>
                      </div>
                      <div className="mt-4 h-1.5 w-full rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${Math.round(issue.confidence * 100)}%` }}
                        />
                      </div>
                      <p className="mt-2 text-muted-foreground">
                        {issue.occurrences} occurrences · {Math.round(issue.confidence * 100)}%
                        confidence
                      </p>
                      <p className="mt-4 flex-1 leading-relaxed text-muted-foreground">
                        Heard in {issue.affected_words.join(", ")}
                      </p>
                      {issue.practice_words.length > 0 && (
                        <p className="mt-4 rounded-xl bg-secondary px-4 py-3">
                          {issue.practice_words.slice(0, 5).join(" · ")}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      <section className="surface report-cta">
        <div>
          <h2>
            {recording
              ? "Keep practicing"
              : session
                ? "Ready for round two?"
                : "Ready to try it yourself?"}
          </h2>
          <p className="mt-2 text-muted-foreground">
            Practice a topic you care about and get feedback on your own words.
          </p>
        </div>
        {recording && (
          <Link to="/upload" className="glass-button shrink-0">
            Analyze another recording
          </Link>
        )}
        <Link to="/conversation" className="action-button">
          Start a conversation
        </Link>
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="aurora-page inner-page report-page">
      <header className="page-width nav-glass">
        <Brand />
        <Link to="/" className="text-link ml-auto">
          <ArrowLeft /> Back home
        </Link>
        <Link to="/conversation" className="glass-button nav-cta">
          New session
        </Link>
      </header>
      <div className="page-width report-content">{children}</div>
    </main>
  );
}

function Stat({
  label,
  value,
  caption,
  tone = "cyan",
}: {
  label: string;
  value: number | null;
  caption: string;
  tone?: string;
}) {
  return (
    <div className="surface score-card" data-tone={tone}>
      <div className="score-ring">
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <circle
            cx="40"
            cy="40"
            r="35"
            fill="none"
            stroke="currentColor"
            opacity=".13"
            strokeWidth="5"
          />
          {value !== null && (
            <circle
              key={value}
              className="score-fill"
              cx="40"
              cy="40"
              r="35"
              pathLength="100"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray="100"
              strokeDashoffset={100 - value}
              fill="none"
            />
          )}
        </svg>
        <strong>
          {value ?? "—"}
          {value !== null && <span className="sr-only"> out of 100</span>}
        </strong>
      </div>
      <div>
        <h2>{label}</h2>
        <p>{caption}</p>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface">
      <p className="text-[.85em] tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 font-mono text-[1.3em] tabular-nums">{value}</p>
    </div>
  );
}

function readable(value: string): string {
  return value.replace(/_/g, " ");
}

function ErrorBanner({ error, className = "" }: { error: ErrorSummary; className?: string }) {
  if (error.isRateLimited) {
    return (
      <div
        className={`flex items-start gap-3 rounded-xl border border-border bg-secondary px-5 py-3 text-sm ${className}`}
      >
        <Clock className="mt-0.5 size-4 shrink-0 text-accent" />
        <span>
          {error.message}
          {error.retryAfterSeconds !== null && (
            <span className="text-muted-foreground">
              {" "}
              You can try again in about {formatWait(error.retryAfterSeconds)}.
            </span>
          )}
        </span>
      </div>
    );
  }
  return (
    <p
      className={`rounded-xl border border-destructive/40 bg-destructive/10 px-5 py-3 text-sm text-destructive ${className}`}
    >
      {error.message}
    </p>
  );
}
