import asyncio
import base64
import io
import json
import wave

import httpx
import pytest
import respx

from app.api.routes.conversation import _stream_response
from app.providers.deepgram.tts import DeepgramTextToSpeechProvider
from app.providers.groq.llm import GroqLLMProvider
from app.services.reply_stream import generate_reply
from tests.conftest import make_wav


def token(text):
    return "data: " + json.dumps({"choices": [{"delta": {"content": text}}]}) + "\n\n"


def events(response):
    assert response.headers["content-type"].startswith("application/x-ndjson")
    return [json.loads(line) for line in response.text.splitlines()]


@pytest.fixture
def providers(settings):
    settings.llm_provider = "groq"
    settings.tts_provider = "deepgram"
    settings.groq_api_key = settings.deepgram_api_key = "fake"
    settings.tts_fallback_providers = "mock"
    with respx.mock(assert_all_called=False) as mock:
        llm = mock.post(settings.groq_base_url + "/chat/completions")
        tts = mock.post(settings.deepgram_base_url + "/v1/speak")
        llm.respond(text=token("Hello. ") + token("How are you?") + "data: [DONE]\n\n")
        yield llm, tts


def pcm(data):
    return httpx.Response(200, content=data, headers={"content-type": "audio/l16;rate=24000"})


@pytest.mark.parametrize("voice", [True, False])
async def test_complete_stream(client, session_id, providers, voice):
    llm, tts = providers
    tts.side_effect = [pcm(b"ab" * 4000), pcm(b"cd" * 170)]
    url = f"/api/v1/sessions/{session_id}/turns"
    if voice:
        response = await client.post(url + "?stream=true", files={"file": ("clip.wav", make_wav())})
    else:
        response = await client.post(url + "/text?stream=true", json={"text": "Hi"})
    body = events(response)
    assert body[0]["transcript"]
    assert json.loads(llm.calls[0].request.content)["stream"] is True
    assert [json.loads(c.request.content)["text"] for c in tts.calls] == ["Hello.", "How are you?"]
    result = body[-1]["result"]
    assert result["reply_text"] == "Hello. How are you?"
    audio = b"".join(base64.b64decode(e["audio"]) for e in body if "audio" in e)
    assert audio == b"ab" * 4000 + b"cd" * 170
    saved = await client.get(result["audio_url"])
    with wave.open(io.BytesIO(saved.content)) as wav:
        assert wav.getframerate() == 24000
        assert wav.readframes(wav.getnframes()) == audio
    turns = (await client.get(f"/api/v1/sessions/{session_id}")).json()["turns"]
    assert len(turns) == 1
    assert turns[0]["assistant_response"] == result["reply_text"]


async def test_overlap_preserves_sentences():
    heard = asyncio.Event()

    class Chat(GroqLLMProvider):
        async def stream_reply(self, messages):
            yield "Dr. Singh paid 3."
            yield "50. "
            await asyncio.wait_for(heard.wait(), timeout=1)
            yield "How much did you pay?"

    class Voice(DeepgramTextToSpeechProvider):
        async def stream_pcm(self, text):
            assert text in ["Dr. Singh paid 3.50.", "How much did you pay?"]
            yield b"ab"

    async def emit(event):
        if "audio" in event:
            heard.set()

    text, _, _ = await generate_reply([], Chat.__new__(Chat), Voice.__new__(Voice), emit)
    assert text == "Dr. Singh paid 3.50. How much did you pay?"


@pytest.mark.parametrize("partial", [False, True])
async def test_tts_fallback_is_one_turn(client, session_id, providers, partial):
    _, tts = providers
    tts.side_effect = ([pcm(b"ab")] if partial else []) + [httpx.Response(503), httpx.Response(503)]
    url = f"/api/v1/sessions/{session_id}"
    body = events(await client.post(url + "/turns/text?stream=true", json={"text": "Hi"}))
    assert any("audio" in event for event in body) == partial
    assert body[-2] == {"fallback": True}
    assert body[-1]["result"]["tts_provider"] == "mock"
    assert len((await client.get(url)).json()["turns"]) == 1


async def test_incomplete_reply_never_committed(client, session_id, providers):
    llm, tts = providers
    llm.respond(text=token("Hello. ") + token("This is incomplete"))
    tts.return_value = pcm(b"ab")
    url = f"/api/v1/sessions/{session_id}"
    body = events(await client.post(url + "/turns/text?stream=true", json={"text": "Hi"}))
    assert body[-1]["error"]["code"] == "PROVIDER_BAD_RESPONSE"
    assert (await client.get(url)).json()["turns"] == []


async def test_disconnect_cancels_worker():
    stopped = asyncio.Event()

    async def run(emit):
        try:
            await emit({"transcript": "Hello"})
            await asyncio.Event().wait()
        finally:
            stopped.set()

    iterator = _stream_response(run).body_iterator
    await anext(iterator)
    await iterator.aclose()
    assert stopped.is_set()


async def test_standard_request_is_unchanged(client, session_id, providers):
    llm, tts = providers
    llm.respond(json={"choices": [{"message": {"content": "Hello!"}}]})
    tts.respond(content=make_wav())
    response = await client.post(f"/api/v1/sessions/{session_id}/turns/text", json={"text": "Hi"})
    assert response.json()["reply_text"] == "Hello!"
    assert "stream" not in json.loads(llm.calls[0].request.content)
    assert tts.calls[0].request.url.params["container"] == "wav"
