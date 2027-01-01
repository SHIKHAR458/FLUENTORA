import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Clock,
  MessagesSquare,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Square,
  Timer,
  Volume2,
} from "lucide-react";

import { Brand } from "@/components/Brand";
import { Waveform } from "@/components/Waveform";
import { useVoiceMeter } from "@/lib/useVoiceMeter";
import { ReplyAudio } from "@/lib/replyAudio";
import {
  endSession,
  fetchAudio,
  sendAudioTurn,
  sendTextTurn,
  startSession,
  summarizeError,
  type ErrorSummary,
  type TurnResult,
  type TurnStream,
} from "@/lib/api";
import { formatWait } from "@/lib/format";
import { useRecorder, VAD_REDEMPTION_MS } from "@/lib/useRecorder";

export const Route = createFileRoute("/conversation")({
  head: () => ({
    meta: [
      { title: "Live session — FLUENTORA" },
      {
        name: "description",
        content:
          "Speak with FLUENTORA in real time. Your transcript is captured for grammar and vocabulary feedback.",
      },
      { property: "og:title", content: "Live session — FLUENTORA" },
      {
        property: "og:description",
        content: "A live voice conversation with your AI speaking partner.",
      },
    ],
  }),
  component: Conversation,
});

type Turn = { id: string; speaker: "assistant" | "you"; text: string };
type Status = "starting" | "idle" | "recording" | "thinking" | "speaking" | "failed";

function Conversation() {
  const navigate = useNavigate();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("starting");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState<ErrorSummary | null>(null);
  const [draft, setDraft] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [ending, setEnding] = useState(false);

  const { enable, measure, disconnect, analyser, context } = useVoiceMeter();
  const [streaming, setStreaming] = useState(false);
  const [preview, setPreview] = useState<Turn[]>([]);
  const [receiving, setReceiving] = useState(false);
  const streamAbort = useRef<AbortController | null>(null);
  const [handsFree, setHandsFree] = useState(false);
  const [requestingMic, setRequestingMic] = useState(false);
  const [playbackIssue, setPlaybackIssue] = useState(false);
  const active = useRef(true);
  const feedRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    startSession()
      .then((session) => {
        if (cancelled) return;
        setSessionId(session.id);
        setStatus("idle");
      })
      .catch((cause) => {
        if (cancelled) return;
        setError(summarizeError(cause));
        setStatus("failed");
      });
    return () => {
      active.current = false;
      streamAbort.current?.abort();
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (status === "starting" || status === "failed") return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => {
    feedRef.current?.scrollTo({
      top: feedRef.current.scrollHeight,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [turns, preview, status]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  /** Plays the reply and resolves when it finishes, so the UI returns to
   *  listening only once FLUENTORA has actually stopped talking. */
  const play = useCallback(
    async (audioUrl: string) => {
      const objectUrl = await fetchAudio(audioUrl);
      if (!active.current) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      const audio = new Audio(objectUrl);
      measure(audio);
      audioRef.current = audio;
      setStatus("speaking");

      await new Promise<void>((resolve) => {
        const finish = () => {
          audio.onended = audio.onerror = audio.onpause = null;
          disconnect();
          audioRef.current = null;
          URL.revokeObjectURL(objectUrl);
          resolve();
        };
        audio.onended = finish;
        audio.onpause = finish;
        const failed = () => {
          setPlaybackIssue(true);
          finish();
        };
        audio.onerror = failed;
        audio.play().catch(failed);
      });
    },
    [measure, disconnect],
  );

  const submit = useCallback(
    async (send: (stream?: TurnStream) => Promise<TurnResult>) => {
      if (streamAbort.current) return;
      const controller = new AbortController();
      streamAbort.current = controller;
      const ctx = context.current;
      const useStream =
        streaming && ctx && ctx.state !== "closed" && typeof ReadableStream !== "undefined";
      let player: ReplyAudio | undefined;
      let interrupted = false;
      let timer: number | undefined;
      const stopAudio = () => player?.close();
      controller.signal.addEventListener("abort", stopAudio);
      disconnect();
      setPlaybackIssue(false);
      setError(null);
      setStatus("thinking");
      try {
        if (useStream) {
          setReceiving(true);
          timer = window.setTimeout(() => controller.abort(), 190000);
        }
        const result = await send(
          useStream
            ? {
                signal: controller.signal,
                onAudio: (chunk) => {
                  if (interrupted || controller.signal.aborted) return;
                  try {
                    player ??= new ReplyAudio(ctx);
                    const first = !player.started;
                    player.push(chunk);
                    if (first) {
                      analyser.current = player.analyser;
                      setStatus("speaking");
                    }
                  } catch {
                    interrupted = true;
                    stopAudio();
                  }
                },
                onText: (transcript, reply) => {
                  if (controller.signal.aborted) return;
                  const items: Turn[] = [{ id: "pending-user", speaker: "you", text: transcript }];
                  if (reply) items.push({ id: "pending-reply", speaker: "assistant", text: reply });
                  setPreview(items);
                },
                onFallback: () => {
                  interrupted = true;
                },
              }
            : undefined,
        );
        window.clearTimeout(timer);
        if (!active.current || controller.signal.aborted) return;
        setReceiving(false);
        setPreview([]);
        setTurns((prev) => [
          ...prev,
          { id: `${result.turn_id}-you`, speaker: "you", text: result.transcript },
          { id: result.turn_id, speaker: "assistant", text: result.reply_text },
        ]);
        if (streaming && !player?.started) setStreaming(false);
        if (player?.started) {
          // Never replay the beginning of a partially heard answer.
          try {
            await player.finish();
          } catch {
            interrupted = true;
          }
          if (interrupted) {
            setPlaybackIssue(true);
            setStreaming(false);
          }
        } else if (result.tts_provider === "mock") setPlaybackIssue(true);
        else await play(result.audio_url);
      } catch (cause) {
        if (!active.current) return;
        if (useStream) setStreaming(false);
        setError(summarizeError(cause));
      } finally {
        window.clearTimeout(timer);
        controller.signal.removeEventListener("abort", stopAudio);
        stopAudio();
        disconnect();
        streamAbort.current = null;
        setReceiving(false);
        setPreview([]);
        setStatus("idle");
      }
    },
    [play, disconnect, context, analyser, streaming],
  );

  const recorder = useRecorder((captured) => {
    if (!sessionId || !active.current) return;
    if (!captured) {
      setError({
        message: "Nothing was recorded. Tap Speak to retry.",
        isRateLimited: false,
        retryAfterSeconds: null,
      });
      setStatus("idle");
      return;
    }
    void submit((stream) => sendAudioTurn(sessionId, captured.blob, captured.filename, stream));
  });
  const { start, release } = recorder;

  const pauseMic = useCallback(() => {
    setHandsFree(false);
    setRequestingMic(false);
    release();
    if (status === "recording") {
      disconnect();
      setStatus("idle");
    }
  }, [release, status, disconnect]);

  // submit returns to idle only after the reply has finished playing.
  useEffect(() => {
    if (!handsFree || ending) return;
    if (error || recorder.error) {
      pauseMic();
      return;
    }
    if (status !== "idle") return;
    let cancelled = false;
    setRequestingMic(true);
    void start().then((stream) => {
      if (cancelled) return;
      setRequestingMic(false);
      if (stream) {
        measure(stream);
        setStatus("recording");
      } else {
        setHandsFree(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [handsFree, ending, error, recorder.error, status, start, measure, pauseMic]);

  function toggleRecording() {
    if (recorder.recording) {
      recorder.stop();
      return;
    }
    setError(null);
    recorder.setError(null);
    enable(streaming);
    setHandsFree(true);
  }

  const sendDraft = useCallback(async () => {
    const text = draft.trim();
    if (!sessionId || !text) return;
    recorder.setError(null);
    enable(streaming);
    setDraft("");
    await submit((stream) => sendTextTurn(sessionId, text, stream));
  }, [draft, sessionId, submit, enable, recorder, streaming]);

  const finish = useCallback(async () => {
    if (!sessionId || ending) return;
    setEnding(true);
    if (recorder.recording) {
      setHandsFree(false);
      const captured = await recorder.flush();
      if (!active.current) return;
      pauseMic();
      if (!captured) {
        setError({
          message: "Nothing was recorded. Tap Speak to retry.",
          isRateLimited: false,
          retryAfterSeconds: null,
        });
        setEnding(false);
        return;
      }
      try {
        // Save the final answer before closing, without starting another playback.
        await sendAudioTurn(sessionId, captured.blob, captured.filename);
      } catch (cause) {
        setError(summarizeError(cause));
        setEnding(false);
        return;
      }
      if (!active.current) return;
    } else {
      pauseMic();
    }
    streamAbort.current?.abort();

    audioRef.current?.pause();
    try {
      await endSession(sessionId);
    } catch {
      // A session that cannot be closed can still be analysed; the report
      // matters more than the status flag.
    }
    if (active.current) navigate({ to: "/insights", search: { session: sessionId } });
  }, [navigate, sessionId, ending, recorder, pauseMic]);

  const busy = ending || requestingMic || status === "thinking" || status === "speaking";
  const hasTurns = turns.length > 0 || preview.length > 0;
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  const blocked = busy || !sessionId;
  const mode = error || recorder.error ? "failed" : status;
  return (
    <main className="aurora-page inner-page session-page">
      <header className="page-width nav-glass">
        <Brand />
        {handsFree ? (
          <button disabled={ending} className="glass-button pause-mic" onClick={pauseMic}>
            <MicOff /> Pause mic
          </button>
        ) : (
          <label className="stream-toggle">
            <input
              type="checkbox"
              role="switch"
              checked={streaming}
              disabled={blocked}
              onChange={(event) => setStreaming(event.target.checked)}
            />
            Stream replies
          </label>
        )}
        <span className="session-time">
          <Timer size={15} />
          {clock}
        </span>
      </header>
      <section className="session-body page-width" data-status={status}>
        <div className={hasTurns ? "coach compact" : "coach"}>
          <Waveform mode={mode} analyser={analyser} />
          <div aria-live="polite">
            <h1>
              {ending
                ? "Ending your session..."
                : requestingMic
                  ? "Allow microphone access"
                  : caption(status, hasTurns)}
            </h1>
            {recorder.recording && recorder.voiceActivity.status === "ending" ? (
              <p>
                Sending in{" "}
                {Math.max(
                  1,
                  Math.ceil((VAD_REDEMPTION_MS - recorder.voiceActivity.quietMs) / 1000),
                )}
                s unless you keep talking…
              </p>
            ) : status === "recording" ? (
              <p>
                {recorder.voiceActivity.status === "unavailable"
                  ? "Tap Send when finished. Listening resumes after the reply."
                  : "Pause briefly to send. Listening resumes after the reply."}
              </p>
            ) : !hasTurns && status === "idle" && !error && !recorder.error ? (
              <p>Tap Speak for hands-free practice or type a message.</p>
            ) : null}
          </div>
        </div>
        <div className="transcript">
          <h2>
            <MessagesSquare aria-hidden="true" size={20} /> Live transcript
          </h2>
          {!hasTurns && status !== "failed" && (
            <div className="transcript-placeholder">
              <MessagesSquare aria-hidden="true" strokeWidth={1.5} />
              <p>Your conversation will appear here.</p>
              <p>Try talking about your day or a trip you remember.</p>
            </div>
          )}
          <div
            ref={feedRef}
            role="log"
            aria-label="Conversation"
            className="session-feed"
            tabIndex={hasTurns ? 0 : undefined}
          >
            {[...turns, ...preview].map((turn) => (
              <div key={turn.id} className={"message surface " + turn.speaker}>
                <span>{turn.speaker === "you" ? "You" : "FLUENTORA"}</span>
                {turn.text}
              </div>
            ))}
            {playbackIssue && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Volume2 className="size-[1em] shrink-0" /> Audio unavailable or interrupted. Read
                the reply above.
              </p>
            )}
          </div>
          <div role="alert">
            {recorder.error && (
              <div className="mb-4 shrink-0 rounded-xl border border-destructive/40 bg-destructive/10 px-5 py-3 text-sm text-destructive">
                {recorder.error}
              </div>
            )}
            {error &&
              (error.isRateLimited ? (
                <div className="mb-4 flex shrink-0 items-start gap-3 rounded-xl border border-border bg-secondary px-5 py-3 text-sm">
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
              ) : (
                <div className="mb-4 shrink-0 rounded-xl border border-destructive/40 bg-destructive/10 px-5 py-3 text-sm text-destructive">
                  {error.message}
                </div>
              ))}
          </div>
          {status === "failed" && (
            <button className="glass-button mx-auto mb-3" onClick={() => window.location.reload()}>
              Try again
            </button>
          )}
          <form
            className="surface message-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!blocked && !recorder.recording) void sendDraft();
            }}
          >
            <input
              value={draft}
              maxLength={4000}
              aria-label="Type a message"
              onChange={(e) => setDraft(e.target.value)}
              disabled={blocked || recorder.recording}
              placeholder="Type a message…"
            />
            <button
              type="submit"
              disabled={blocked || recorder.recording || !draft.trim()}
              aria-label="Send typed turn"
            >
              <Send size={18} />
            </button>
          </form>
        </div>
        <div className="talk-controls">
          <button
            onClick={toggleRecording}
            disabled={blocked}
            aria-label={
              recorder.recording ? "Send now" : handsFree ? "Hands-free" : "Speak hands-free"
            }
            className={recorder.recording ? "action-button recording" : "action-button"}
          >
            {recorder.recording ? (
              <>
                <Square className="size-4" fill="currentColor" />
                Send now
              </>
            ) : (
              <>
                <Mic size={19} />
                {handsFree ? "Hands-free" : "Speak"}
              </>
            )}
          </button>
          <button
            onClick={() => void finish()}
            disabled={!sessionId || ending || status === "thinking" || receiving}
            className="glass-button"
          >
            <PhoneOff size={17} />
            {ending ? "Ending…" : "End & review"}
          </button>
        </div>
      </section>
    </main>
  );
}

function caption(status: Status, hasTurns: boolean): string {
  switch (status) {
    case "starting":
      return "Starting your session…";
    case "recording":
      return "Listening…";
    case "thinking":
      return "Thinking…";
    case "speaking":
      return "FLUENTORA is speaking";
    case "failed":
      return "Couldn’t start your session";
    default:
      return hasTurns ? "Your turn" : "What’s on your mind?";
  }
}
