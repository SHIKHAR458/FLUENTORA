# FLUENTORA

I built FLUENTORA for my college project. The idea was to give someone
practising spoken English a chance to finish a thought before getting
corrections.

Try answering “What was the hardest part of your last project?” out loud.
The coach asks follow-up questions as you go. When you select **End & review**,
you can go back through your own sentences, see where you paused and read
suggestions for grammar and word choice.

If you already have a recording, you can skip the conversation and upload it.
There’s also a **sample report** on the home page if you just want to look around.

## What took some figuring out

One thing I wanted to fix was the wait between finishing an answer and hearing
the coach reply. I could have shortened the pause that tells the microphone
you’re done speaking. But if you’re trying to find the right word, that’s
exactly when you need a little extra time.

I kept the pause at 1.4 seconds and changed how the reply plays back. With
**Stream replies** enabled, Deepgram can start reading the first sentence
while Groq is still writing the rest. The microphone comes back on when the
coach finishes speaking. There’s still a delay because the app waits for
your full answer before sending it for transcription.

Streaming is off by default. You can turn it on before you start speaking
and try the same question both ways.

## Reading the report

Groq suggests edits to your sentences. The [fluency score](backend/app/analysis/fluency.py)
comes from the transcript and word timings. It starts at 100, and each of
these four things can take off up to 25 points.

- Speaking pace outside the reference range of 110–160 words per minute
- How often you pause for a second or longer
- Filler words per 100 words
- Repetitions and restarts per 100 words

A pause for emphasis in a presentation counts the same as a pause because
you lost your train of thought. That’s why I’d look at the examples in the
report before deciding what to practise next.

### If you’re uploading a recording

For a mock interview, trim the clip to just your answer. FLUENTORA treats
all voices as one speaker, so leaving the interviewer in will affect your score.

You can preview an MP4, WebM, MP3, WAV, M4A or OGG file in your browser.
Clips can be **10 seconds to 5 minutes** long and up to **100 MB**.
When you click **Analyze recording**, FFmpeg extracts the first audio track
and the backend sends it to Groq for transcription. The app ignores the video
frames and discards the media after processing.

FLUENTORA saves the transcript, word timings and feedback. Live conversations
also save the audio. **Keep report links private.** Anyone with the link can
read the transcript and feedback.

## Running it locally

The [frontend](frontend/src/routes/) uses React, TypeScript and TanStack Start.
The [backend](backend/app/) is a Python API built with FastAPI. It uses SQLite
by default, so you can try the app without setting up PostgreSQL.

Install Python 3.12, uv, Node.js, Bun and FFmpeg. Check that you can run
both `ffmpeg` and `ffprobe` from your terminal.

From the project root, copy [the backend settings](backend/.env.example)
if you don’t already have a `backend/.env` file. On Windows, use PowerShell.

```powershell
if (!(Test-Path backend/.env)) {
    Copy-Item backend/.env.example backend/.env
}
```

In `backend/.env`, set `GROQ_API_KEY` for transcription, conversation and
feedback, and `DEEPGRAM_API_KEY` for the coach’s voice. Keep both keys out of
the frontend and out of Git.

Run `.\dev.ps1` in PowerShell to start both servers. Open
[FLUENTORA](http://localhost:8080) and allow microphone access.
Use `.\dev.ps1 status` to check the servers and `.\dev.ps1 stop` to stop them.

You can also start the two servers in separate terminals from the project root.

```sh
# Terminal 1
cd backend
uv run uvicorn app.main:app --port 8001
```

```sh
# Terminal 2
cd frontend
bun install
bun run dev --port 8080
```

The [interactive API docs](http://localhost:8001/docs) list the endpoints
for conversations, recordings and reports.

### If something isn’t working

- **The microphone won’t start.** Open the app on `localhost` or over HTTPS
  and check the site’s microphone permission.
- **The page loads but requests fail.** Check that the API docs open. If
  you changed ports, set `VITE_API_BASE_URL` in `frontend/.env` to the backend
  address and include the frontend origin in `CORS_ALLOWED_ORIGINS` in `backend/.env`.
- **Pronunciation is missing.** It’s optional and only available for live
  sessions. For audio-based scoring, run `uv sync --group pronunciation` in
  `backend/`, set `PRONUNCIATION_PROVIDER=wav2vec2` in `backend/.env` and
  `VITE_ENABLE_PRONUNCIATION=true` in `frontend/.env`. Restart both servers.
  The first run downloads the model.

For hosting and PostgreSQL setup, see the [deployment guide](DEPLOY.md).
Check that your host accepts 100 MB uploads and that your reverse proxy
forwards streaming replies without buffering them.
