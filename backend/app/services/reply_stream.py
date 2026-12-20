"""Overlap the first spoken sentence with the remainder of a Groq reply."""

import asyncio
import base64
import io
import re
import time
import wave
from collections.abc import Awaitable, Callable
from contextlib import aclosing

from app.core.errors import AppError, ProviderBadResponseError
from app.models import ChatMessage, SynthesizedSpeech
from app.providers.base import LLMProvider, TextToSpeechProvider
from app.providers.deepgram.tts import DeepgramTextToSpeechProvider, SAMPLE_RATE
from app.providers.fallback import FallbackTextToSpeechProvider
from app.providers.groq.llm import GroqLLMProvider

Emit = Callable[[dict], Awaitable[None]]

# Wait for whitespace to avoid splitting a decimal or an incomplete token.
_BOUNDARY = re.compile(r'(?<!\bMr)(?<!\bMs)(?<!\bDr)(?<!\bMrs)(?<!\b[A-Z])[.!?]+["”’\x27)]*\s+')


async def generate_reply(
    messages: list[ChatMessage], llm: LLMProvider, tts: TextToSpeechProvider,
    emit: Emit | None,
) -> tuple[str, SynthesizedSpeech, dict[str, int]]:
    primary = tts.primary if isinstance(tts, FallbackTextToSpeechProvider) else tts
    started = time.perf_counter()
    if emit and isinstance(llm, GroqLLMProvider) and isinstance(primary, DeepgramTextToSpeechProvider):
        return await _stream(messages, llm, primary, tts, emit, started)

    reply = await llm.reply(messages)
    generated = time.perf_counter()
    speech = await tts.synthesize(reply.text)
    return reply.text, speech, {
        "llm": int((generated - started) * 1000),
        "tts": int((time.perf_counter() - generated) * 1000),
    }


async def _stream(
    messages: list[ChatMessage], llm: GroqLLMProvider,
    voice: DeepgramTextToSpeechProvider, fallback: TextToSpeechProvider,
    emit: Emit, started: float,
) -> tuple[str, SynthesizedSpeech, dict[str, int]]:
    pcm = bytearray()
    text = ""
    split = 0
    first = None
    tts_ms = 0

    async def speak(part: str) -> None:
        nonlocal tts_ms
        before = len(pcm)
        begin = time.perf_counter()
        try:
            async with aclosing(voice.stream_pcm(part)) as chunks:
                async for chunk in chunks:
                    if len(pcm) + len(chunk) > SAMPLE_RATE * 2 * 300:
                        raise ProviderBadResponseError("Speech exceeded the playback limit.")
                    pcm.extend(chunk)
                    await emit({"audio": base64.b64encode(chunk).decode("ascii")})
            if len(pcm) == before:
                raise ProviderBadResponseError("No speech audio received.")
        finally:
            tts_ms += int((time.perf_counter() - begin) * 1000)

    try:
        try:
            async with aclosing(llm.stream_reply(messages)) as tokens:
                async for token in tokens:
                    text += token
                    if first is None and (match := _BOUNDARY.search(text)):
                        split = match.end()
                        await emit({"reply": text[:split].strip()})
                        first = asyncio.create_task(speak(text[:split].strip()))
            if not text.strip():
                raise ProviderBadResponseError("The model returned an empty reply.")
        except ProviderBadResponseError:
            # Never regenerate different words after speech has started.
            if first is not None:
                raise
            text = (await llm.reply(messages)).text
        llm_ms = int((time.perf_counter() - started) * 1000)
        await emit({"reply": text.strip()})
        try:
            if first is not None:
                await first
            # Cap synthesis at two requests even for long or punctuated replies.
            tail = text[split:].strip()
            if tail:
                await speak(tail)
        except AppError:
            # Save a complete recording via the original provider chain. A
            # client that heard partial audio must not replay it from the start.
            begin = time.perf_counter()
            speech = await fallback.synthesize(text.strip())
            tts_ms += int((time.perf_counter() - begin) * 1000)
            await emit({"fallback": True})
        else:
            output = io.BytesIO()
            with wave.open(output, "wb") as wav:
                wav.setparams((1, 2, SAMPLE_RATE, 0, "NONE", ""))
                wav.writeframes(pcm)
            speech = SynthesizedSpeech(audio=output.getvalue(), format="wav", provider=voice.name)
        return text.strip(), speech, {"llm": llm_ms, "tts": tts_ms}
    finally:
        if first is not None:
            first.cancel()
            await asyncio.gather(first, return_exceptions=True)
