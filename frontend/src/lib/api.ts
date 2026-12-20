/**
 * The only place that knows the backend exists.
 *
 * Every shape here mirrors a pydantic model in `app/models.py`. When the
 * backend changes a field, this file is the single place to follow it.
 */

const BASE_URL = (import.meta.env["VITE_API_BASE_URL"] ?? "http://localhost:8001").replace(
  /\/+$/,
  "",
);

export type Speaker = "user" | "assistant";

export type TurnResult = {
  session_id: string;
  turn_id: string;
  transcript: string;
  reply_text: string;
  audio_url: string;
  tts_provider: string;
  history_messages: number;
  timings_ms: Record<string, number>;
};

export type SessionSummary = {
  id: string;
  status: "active" | "completed" | "expired";
  started_at: string;
  duration_seconds: number;
  turn_count: number;
};

export type GrammarIssue = {
  id: string;
  turn_id: string | null;
  original: string;
  corrected: string;
  explanation: string;
  category: string;
  confidence: number;
};

export type GrammarAnalysis = {
  session_id: string;
  provider: string;
  sentences_analyzed: number;
  words_analyzed: number;
  grammar_score: number;
  issue_count: number;
  issues: GrammarIssue[];
};

export type VocabularyIssue = {
  id: string;
  type: string;
  text: string;
  occurrences: number;
  example: string;
  suggestions: string[];
  explanation: string;
  confidence: number;
};

export type VocabularyAnalysis = {
  session_id: string;
  provider: string;
  words_analyzed: number;
  unique_words: number;
  lexical_diversity: number;
  vocabulary_score: number;
  issue_count: number;
  issues: VocabularyIssue[];
};

export type FluencyFinding = {
  id: string;
  type: "filler" | "long_pause" | "repetition" | "restart";
  text: string;
  occurrences: number;
  detail: string;
};

export type FluencyAnalysis = {
  session_id: string;
  timed_words: number;
  analyzed_seconds: number;
  speaking_rate_wpm: number;
  articulation_rate_wpm: number;
  pause_count: number;
  long_pause_count: number;
  total_pause_seconds: number;
  filler_count: number;
  repetition_count: number;
  restart_count: number;
  /** null when the conversation had no timed speech to measure. */
  fluency_score: number | null;
  note: string;
  findings: FluencyFinding[];
};

export type PronunciationIssue = {
  id: string;
  expected_phoneme: string;
  detected_phoneme: string;
  occurrences: number;
  confidence: number;
  affected_words: string[];
  practice_words: string[];
  explanation: string;
};

export type PronunciationAnalysis = {
  session_id: string;
  provider: string;
  analyzed_seconds: number;
  words_analyzed: number;
  phonemes_analyzed: number;
  substitutions_found: number;
  /** null when there was no spoken audio to analyse. */
  pronunciation_score: number | null;
  note: string;
  issue_count: number;
  issues: PronunciationIssue[];
};

/** Carries the backend's own error code, so the UI can react to the cause
 *  rather than pattern-matching on a message string. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

// Both our own per-request limiter and a provider's own quota surface as
// this pair of codes. Grouped here so the UI can show "wait and try again"
// once, instead of every screen re-deriving which codes mean that.
const RATE_LIMIT_CODES = new Set(["RATE_LIMITED", "PROVIDER_RATE_LIMITED"]);

export type ErrorSummary = {
  message: string;
  /** True for our own per-IP limiter or a provider's own quota - both mean
   *  "wait and retry", not "something is broken". */
  isRateLimited: boolean;
  /** Seconds until retrying is likely to work, when the server knows one.
   *  A provider's own quota often does not give an exact figure. */
  retryAfterSeconds: number | null;
};

/** Turns any thrown value into copy the UI can show directly, so no screen
 *  has to know the shape of ApiError or re-derive what a rate limit is. */
export function summarizeError(cause: unknown): ErrorSummary {
  if (cause instanceof ApiError) {
    const isRateLimited = RATE_LIMIT_CODES.has(cause.code);
    const details = cause.details;
    const retryAfterSeconds =
      isRateLimited &&
      details &&
      typeof details === "object" &&
      "retry_after_seconds" in details &&
      typeof (details as { retry_after_seconds: unknown }).retry_after_seconds === "number"
        ? (details as { retry_after_seconds: number }).retry_after_seconds
        : null;
    return { message: cause.message, isRateLimited, retryAfterSeconds };
  }
  return {
    message: "Something went wrong. Check the backend logs and try again.",
    isRateLimited: false,
    retryAfterSeconds: null,
  };
}

async function fetchResponse(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, init);
  } catch {
    throw new ApiError(
      "NETWORK_ERROR",
      `Could not reach the backend at ${BASE_URL}. Is the API server running?`,
      0,
    );
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const envelope = body?.error;
    throw new ApiError(
      envelope?.code ?? "HTTP_ERROR",
      envelope?.message ?? `Request failed with status ${response.status}.`,
      response.status,
      envelope?.details,
    );
  }

  return response;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetchResponse(path, init);
  return response.json();
}

export type TurnStream = {
  signal: AbortSignal;
  onAudio: (pcm: string) => void;
  onText: (transcript: string, reply: string) => void;
  onFallback: () => void;
};

async function requestTurn(
  path: string,
  init: RequestInit,
  stream?: TurnStream,
): Promise<TurnResult> {
  if (!stream) return request<TurnResult>(path, init);
  const response = await fetchResponse(path + "?stream=true", { ...init, signal: stream.signal });
  // An older backend ignores the query parameter and returns a normal turn.
  if (!response.headers.get("content-type")?.includes("application/x-ndjson")) {
    return response.json();
  }
  const reader = response.body?.getReader();
  const interrupted = new ApiError(
    "STREAM_ERROR",
    "Reply interrupted. Streaming is off for the next turn.",
    0,
  );
  if (!reader) throw interrupted;
  const decoder = new TextDecoder();
  let pending = "";
  let transcript = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw interrupted;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      if (pending.length > 1_000_000) throw interrupted;
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (typeof event.error?.code === "string" && typeof event.error.message === "string")
          throw new ApiError(
            event.error.code,
            event.error.message,
            response.status,
            event.error.details,
          );
        if (
          typeof event.result?.turn_id === "string" &&
          typeof event.result.transcript === "string" &&
          typeof event.result.reply_text === "string" &&
          typeof event.result.audio_url === "string"
        )
          return event.result;
        if (typeof event.transcript === "string") {
          transcript = event.transcript;
          stream.onText(transcript, "");
        } else if (typeof event.reply === "string") stream.onText(transcript, event.reply);
        else if (typeof event.audio === "string") stream.onAudio(event.audio);
        else if (event.fallback === true) stream.onFallback();
        else throw interrupted;
      }
    }
  } catch (cause) {
    throw cause instanceof ApiError ? cause : interrupted;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function startSession(): Promise<SessionSummary> {
  return request<SessionSummary>("/api/v1/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}

export function getSession(sessionId: string): Promise<SessionSummary> {
  return request<SessionSummary>(`/api/v1/sessions/${sessionId}`);
}

export function endSession(sessionId: string): Promise<SessionSummary> {
  return request<SessionSummary>(`/api/v1/sessions/${sessionId}/end`, {
    method: "POST",
  });
}

/**
 * The filename matters: the backend decides whether it can decode the upload
 * from the extension, so a browser blob must be named with one it accepts.
 */
export function sendAudioTurn(
  sessionId: string,
  blob: Blob,
  filename: string,
  stream?: TurnStream,
): Promise<TurnResult> {
  const form = new FormData();
  form.append("file", blob, filename);
  return requestTurn(
    `/api/v1/sessions/${sessionId}/turns`,
    {
      method: "POST",
      body: form,
    },
    stream,
  );
}

export function sendTextTurn(
  sessionId: string,
  text: string,
  stream?: TurnStream,
): Promise<TurnResult> {
  return requestTurn(
    `/api/v1/sessions/${sessionId}/turns/text`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    },
    stream,
  );
}

/** Returns an object URL the caller owns and must revoke. */
export async function fetchAudio(audioUrl: string): Promise<string> {
  const response = await fetch(`${BASE_URL}${audioUrl}`);
  if (!response.ok)
    throw new ApiError("AUDIO_ERROR", "Reply audio could not be loaded.", response.status);
  return URL.createObjectURL(await response.blob());
}

export type RecordingTranscript = {
  duration_seconds: number;
  entries: { speaker: Speaker; text: string }[];
};

export const recordingTranscript = (id: string) =>
  request<RecordingTranscript>(`/api/v1/sessions/${encodeURIComponent(id)}/transcript`);

export function uploadRecording(
  file: File,
  signal: AbortSignal,
  onUpload: (percent: number) => void,
) {
  return new Promise<string>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const xhr = new XMLHttpRequest();
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    xhr.open("POST", BASE_URL + "/api/v1/recordings?extension=" + encodeURIComponent(extension));
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.responseType = "json";
    xhr.timeout = 300000;
    const abort = () => xhr.abort();
    signal.addEventListener("abort", abort, { once: true });
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    xhr.onabort = () => reject(signal.reason);
    xhr.onerror = () =>
      reject(
        new ApiError(
          "NETWORK_ERROR",
          "Upload interrupted. Check your connection and try again.",
          0,
        ),
      );
    xhr.ontimeout = () =>
      reject(
        new ApiError("TIMEOUT", "The recording took too long to process. Try a shorter clip.", 0),
      );
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onUpload(Math.floor((event.loaded * 100) / event.total));
    };
    xhr.upload.onload = () => onUpload(100);
    xhr.onload = () => {
      const body = xhr.response;
      if (xhr.status === 201 && typeof body?.session_id === "string")
        return resolve(body.session_id);
      const error = body?.error;
      reject(
        new ApiError(
          error?.code ?? "UPLOAD_ERROR",
          error?.message ?? "The recording could not be processed.",
          xhr.status,
          error?.details,
        ),
      );
    };
    xhr.send(file);
  });
}

const analysis = async (sessionId: string, kind: string, reuse = false) => {
  const path = `/api/v1/sessions/${sessionId}/analysis/${kind}`;
  if (reuse) {
    try {
      return await request(path);
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.code === "ANALYSIS_NOT_FOUND")) throw cause;
    }
  }
  return request(path, { method: "POST" });
};

export const runGrammar = (id: string, reuse = false) =>
  analysis(id, "grammar", reuse) as Promise<GrammarAnalysis>;
export const runVocabulary = (id: string, reuse = false) =>
  analysis(id, "vocabulary", reuse) as Promise<VocabularyAnalysis>;
export const runFluency = (id: string, reuse = false) =>
  analysis(id, "fluency", reuse) as Promise<FluencyAnalysis>;
export const runPronunciation = (id: string) =>
  analysis(id, "pronunciation") as Promise<PronunciationAnalysis>;

/**
 * Pronunciation needs the phoneme model, which only some deployments run.
 * It is off unless VITE_ENABLE_PRONUNCIATION is exactly "true", so a build that
 * forgets the variable hides the feature instead of offering a button that
 * cannot work.
 */
export const PRONUNCIATION_ENABLED = import.meta.env["VITE_ENABLE_PRONUNCIATION"] === "true";

export { BASE_URL };
