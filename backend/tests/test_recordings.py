import subprocess
from pathlib import Path

import pytest

from app.api.routes import recordings
from app.core.ratelimit import classify
from app.models import Transcription
from app.providers.mock.stt import MockSpeechToTextProvider
from tests.conftest import make_wav

URL = "/api/v1/recordings?extension="


def generate(path: Path, seconds=11, video=False, audio=True):
    args = ["ffmpeg", "-v", "error", "-nostdin"]
    if video:
        args += ["-f", "lavfi", "-i", "color=size=64x64:rate=1"]
    if audio:
        args += ["-f", "lavfi", "-i", "sine=frequency=400:sample_rate=16000"]
    subprocess.run([*args, "-t", str(seconds), str(path)], check=True)
    return path.read_bytes()


@pytest.mark.parametrize("ext", ["mp4", "webm", "wav", "mp3", "m4a", "ogg"])
async def test_recording_report(client, tmp_path, ext, monkeypatch):
    media = generate(tmp_path / ("sample." + ext), video=ext in ("mp4", "webm"))
    paths = []
    extract = recordings.extract_speech

    def inspect(path, extension):
        paths.append(path)
        return extract(path, extension)

    monkeypatch.setattr(recordings, "extract_speech", inspect)
    response = await client.post(URL + ext, content=media)
    assert response.status_code == 201, response.text
    assert paths and not paths[0].exists()
    base = "/api/v1/sessions/" + response.json()["session_id"]
    transcript = (await client.get(base + "/transcript")).json()
    assert transcript["status"] == "completed"
    assert transcript["duration_seconds"] == pytest.approx(11, abs=0.2)
    assert len(transcript["entries"]) == 1
    assert transcript["entries"][0]["audio_url"] is None
    assert transcript["entries"][0]["speaker"] == "user"
    for kind in ("fluency", "grammar", "vocabulary"):
        report = await client.post(base + "/analysis/" + kind)
        assert report.status_code == 200
        assert report.json()[kind + "_score"] is not None
    assert (await client.post(base + "/turns/text", json={"text": "Hi"})).status_code == 409


async def test_upload_limits(client, monkeypatch):
    assert classify("POST", "/api/v1/recordings") == "analysis"
    assert (await client.post(URL + "exe", content=b"abc")).status_code == 415
    assert (await client.post(URL + "wav", content=b"")).status_code == 400
    monkeypatch.setattr(recordings, "MAX_BYTES", 3)
    assert (await client.post(URL + "wav", content=b"abcd")).status_code == 413

    async def chunks():
        yield b"ab"
        yield b"cd"

    assert (await client.post(URL + "mp4", content=chunks())).status_code == 413


async def test_bad_media(client, tmp_path):
    assert (await client.post(URL + "wav", content=b"garbage")).status_code == 400
    assert (await client.post(URL + "mp3", content=make_wav())).status_code == 415
    assert (await client.post(URL + "wav", content=make_wav())).status_code == 400
    movie = generate(tmp_path / "no-audio.mp4", video=True, audio=False)
    response = await client.post(URL + "mp4", content=movie)
    assert "no audio track" in response.json()["error"]["message"]
    long_file = generate(tmp_path / "long.wav", seconds=301)
    assert (await client.post(URL + "wav", content=long_file)).status_code == 413
    wav = make_wav(seconds=10)
    silent = wav[:44] + bytes(len(wav) - 44)
    response = await client.post(URL + "wav", content=silent)
    assert "silent" in response.json()["error"]["message"]


async def test_no_transcript(client, monkeypatch):
    async def empty(*args):
        return Transcription(text=" ")

    monkeypatch.setattr(MockSpeechToTextProvider, "transcribe", empty)
    response = await client.post(URL + "wav", content=make_wav(seconds=10))
    assert "No speech" in response.json()["error"]["message"]
