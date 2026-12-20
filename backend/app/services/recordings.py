"""Single-speaker file imports. Only text and word timings survive the import."""

import io
import json
import subprocess
import wave
from array import array
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.audio.processing import TARGET_SAMPLE_RATE, require_ffmpeg
from app.core.errors import AudioTooLargeError, InvalidAudioError, UnsupportedAudioFormatError
from app.models import Session, SessionStatus, Turn
from app.providers.base import SpeechToTextProvider
from app.sessions.repository import SessionRepository

MAX_BYTES = 100_000_000
MIN_SECONDS = 10
MAX_SECONDS = 300
FORMATS = {"mp4": "mov", "m4a": "mov", "webm": "webm", "mp3": "mp3", "wav": "wav", "ogg": "ogg"}


def _run(args: list[str]) -> bytes:
    try:
        return subprocess.run(
            args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            check=True, timeout=45,
        ).stdout
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        raise InvalidAudioError("Could not decode this recording. Check the file and try again.") from exc


def extract_speech(path: Path, extension: str) -> tuple[bytes, float]:
    require_ffmpeg()
    # Limit input to local media containers, excluding playlists and remote URLs.
    source = [
        "-v", "error", "-protocol_whitelist", "file",
        "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav,ogg",
        "-i", str(path),
    ]
    info = json.loads(_run([
        "ffprobe", *source, "-select_streams", "a:0",
        "-show_entries", "stream=codec_type:format=format_name,duration", "-of", "json",
    ]))
    media = info.get("format", {})
    if FORMATS[extension] not in media.get("format_name", "").split(","):
        raise UnsupportedAudioFormatError("The file content does not match its extension.")
    if not info.get("streams"):
        raise InvalidAudioError("This recording has no audio track.")
    # Some streams have no duration header. Always bound and measure decoded audio.
    if float(media.get("duration", 0)) > MAX_SECONDS + 0.1:
        raise AudioTooLargeError("Choose a recording up to 5 minutes long.")
    pcm = _run([
        "ffmpeg", "-nostdin", "-xerror", *source, "-map", "0:a:0",
        "-t", str(MAX_SECONDS + 1), "-ac", "1", "-ar", str(TARGET_SAMPLE_RATE),
        "-f", "s16le", "pipe:1",
    ])
    duration = len(pcm) / (TARGET_SAMPLE_RATE * 2)
    if duration > MAX_SECONDS:
        raise AudioTooLargeError("Choose a recording up to 5 minutes long.")
    if duration < MIN_SECONDS:
        raise InvalidAudioError("Include at least 10 seconds of audio.")
    if not any(abs(sample) > 8 for sample in array("h", pcm)):
        raise InvalidAudioError("The audio track is silent. Choose a recording with clear speech.")
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setparams((1, 2, TARGET_SAMPLE_RATE, 0, "NONE", ""))
        wav.writeframes(pcm)
    return output.getvalue(), duration


async def transcribe_recording(
    audio: bytes, duration: float, stt: SpeechToTextProvider, sessions: SessionRepository
) -> str:
    transcript = await stt.transcribe(audio, "recording.wav", "audio/wav")
    if not transcript.text.strip():
        raise InvalidAudioError("No speech was recognized. Try a clearer recording.")
    now = datetime.now(timezone.utc)
    start = now - timedelta(seconds=duration)
    turn = Turn(index=0, created_at=start, transcript=transcript.text.strip(), words=transcript.words)
    session = Session(
        started_at=start, last_activity_at=now, ended_at=now,
        status=SessionStatus.COMPLETED, turns=[turn],
    )
    await sessions.create(session)
    return session.id
