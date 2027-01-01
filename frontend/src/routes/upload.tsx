import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  ShieldCheck,
  FileAudio,
  FileVideo,
  Loader2,
  Mic,
  SpellCheck,
  Upload,
  X,
} from "lucide-react";

import { Brand } from "@/components/Brand";
import { uploadRecording, summarizeError } from "@/lib/api";
import { formatDuration, formatWait } from "@/lib/format";

export const Route = createFileRoute("/upload")({
  head: () => ({ meta: [{ title: "Analyze a recording — FLUENTORA" }] }),
  component: UploadPage,
});

const formats = [".mp4", ".webm", ".mp3", ".wav", ".m4a", ".ogg"];
const checks = [
  {
    icon: AudioLines,
    label: "Fluency and pace",
    detail: "See your words per minute, long pauses and filler words.",
  },
  {
    icon: SpellCheck,
    label: "Grammar",
    detail: "Review sentence corrections with clear explanations.",
  },
  {
    icon: BookOpen,
    label: "Vocabulary",
    detail: "Discover alternatives to words and phrases you repeat.",
  },
];

function UploadPage() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [dragging, setDragging] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    if (!file) return;
    const local = URL.createObjectURL(file);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [file]);

  useEffect(() => () => request.current?.abort(), []);

  function choose(files: FileList | null) {
    if (request.current || !files?.length) return;
    const next = files[0]!;
    if (files.length !== 1) return setError("Choose one recording at a time.");
    if (!formats.some((ext) => next.name.toLowerCase().endsWith(ext)))
      return setError("Choose an MP4, WebM, MP3, WAV, M4A or OGG file.");
    if (!next.size || next.size > 100_000_000)
      return setError("Choose a non-empty recording up to 100 MB.");
    setDuration(null);
    setPreviewFailed(false);
    setError("");
    if (file !== next) setUrl("");
    setFile(next);
  }

  const invalidDuration = duration !== null && (duration < 10 || duration > 300.1);
  const video =
    file &&
    (file.type.startsWith("video/") ||
      (!file.type.startsWith("audio/") && /\.(mp4|webm)$/i.test(file.name)));
  const Player = video ? "video" : "audio";

  async function analyze() {
    if (!file || request.current || invalidDuration) return;
    const controller = new AbortController();
    request.current = controller;
    setProgress(0);
    setError("");
    try {
      const session = await uploadRecording(file, controller.signal, setProgress);
      if (controller.signal.aborted) return;
      // Keep the original filename out of requests, logs and shared links.
      try {
        sessionStorage.setItem("recording-" + session, file.name);
      } catch {
        /* Optional label. */
      }
      await navigate({ to: "/insights", search: { session, recording: true } });
    } catch (cause) {
      if (!controller.signal.aborted) {
        const issue = summarizeError(cause);
        setError(
          issue.message +
            (issue.retryAfterSeconds
              ? " Try again in " + formatWait(issue.retryAfterSeconds) + "."
              : ""),
        );
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setProgress(null);
    }
  }

  return (
    <main className="aurora-page inner-page upload-page">
      <header className="page-width nav-glass">
        <Brand />
        <Link className="text-link" to="/">
          <ArrowLeft /> Back home
        </Link>
      </header>
      <div className="page-width upload-content">
        <h1>
          Analyze your <em>recording.</em>
        </h1>
        <p>Choose a presentation, interview answer or practice speech in English.</p>
        <div className="upload-grid">
          <section aria-label="Recording upload" className="surface upload-panel">
            <input
              ref={input}
              type="file"
              hidden
              accept={formats.join(",")}
              onChange={(e) => {
                choose(e.currentTarget.files);
                e.currentTarget.value = "";
              }}
            />
            {progress !== null ? (
              <div className="upload-progress" role="status">
                <Loader2 className="animate-spin text-primary" size={36} aria-hidden="true" />
                <h2>
                  {progress < 100
                    ? "Uploading " + progress + "%"
                    : "Extracting and transcribing audio…"}
                </h2>
                {progress < 100 && (
                  <progress aria-label="Recording upload" max={100} value={progress} />
                )}
                <p>
                  {progress < 100
                    ? "Keep this page open."
                    : "Next, we’ll check your fluency, grammar and vocabulary."}
                </p>
              </div>
            ) : !file ? (
              <div
                className="drop-zone"
                data-dragging={dragging}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={(e) => {
                  if (
                    !(e.relatedTarget instanceof Node) ||
                    !e.currentTarget.contains(e.relatedTarget)
                  )
                    setDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  choose(e.dataTransfer.files);
                }}
              >
                <span className="upload-icon">
                  <Upload aria-hidden="true" />
                </span>
                <h2>Drop a video or audio file here</h2>
                <p className="file-formats">MP4, WebM, MP3, WAV, M4A or OGG</p>
                <button
                  type="button"
                  className="action-button"
                  onClick={() => input.current?.click()}
                >
                  Browse files
                </button>
                <small>10 seconds to 5 minutes · Up to 100 MB</small>
              </div>
            ) : (
              <div className="upload-preview">
                <div className="file-info">
                  {video ? <FileVideo /> : <FileAudio />}
                  <div>
                    <strong title={file.name}>{file.name}</strong>
                    <p>
                      {(file.size / 1e6).toFixed(2)} MB ·{" "}
                      {duration === null ? "Duration checked on upload" : formatDuration(duration)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove recording"
                    onClick={() => {
                      setFile(null);
                      setUrl("");
                      setError("");
                      setDuration(null);
                    }}
                  >
                    <X />
                  </button>
                </div>
                {previewFailed ? (
                  <p>
                    Preview unavailable in this browser. You can still submit the recording for
                    validation.
                  </p>
                ) : (
                  url && (
                    <Player
                      key={url}
                      src={url}
                      controls
                      playsInline
                      preload="metadata"
                      onError={() => setPreviewFailed(true)}
                      onDurationChange={(e) => {
                        const value = e.currentTarget.duration;
                        if (Number.isFinite(value)) setDuration(value);
                      }}
                    />
                  )
                )}
                <div className="upload-actions">
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => input.current?.click()}
                  >
                    Replace file
                  </button>
                  <button
                    type="button"
                    className="action-button"
                    disabled={invalidDuration}
                    onClick={() => void analyze()}
                  >
                    Analyze recording <ArrowRight />
                  </button>
                </div>
              </div>
            )}
            {(error || invalidDuration) && (
              <p className="upload-error" role="alert">
                {error || "Choose a clip between 10 seconds and 5 minutes."}
              </p>
            )}
          </section>
          <section className="upload-checks">
            <div className="eyebrow">Your report</div>
            <h2>What we’ll analyze</h2>
            {checks.map(({ icon: Icon, label, detail }) => (
              <div className="upload-check" key={label}>
                <span className="skill-icon">
                  <Icon />
                </span>
                <div>
                  <h3>{label}</h3>
                  <p>{detail}</p>
                </div>
              </div>
            ))}
            <p className="speaker-note">
              <Mic /> One speaker only. All voices are scored together.
            </p>
          </section>
        </div>
        <div className="upload-privacy">
          <ShieldCheck aria-hidden="true" />
          <p>
            Selecting a file only previews it here. When you analyze it, FLUENTORA sends extracted
            audio and text to Groq and discards the media. We keep the transcript, word timings and
            report. Anyone with the report link can read them.
          </p>
        </div>
      </div>
    </main>
  );
}
