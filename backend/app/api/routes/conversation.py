import asyncio
import json
import logging
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field

from app.api.deps import ConversationServiceDep
from app.conversation.transcript import Transcript
from app.core.errors import AppError
from app.models import Session, Speaker, TurnResult
from app.services.reply_stream import Emit

router = APIRouter(prefix="/api/v1/sessions", tags=["conversation"])

MEDIA_TYPES = {
    "wav": "audio/wav",
    "mp3": "audio/mpeg",
    "ogg": "audio/ogg",
    "flac": "audio/flac",
}


class StartSessionRequest(BaseModel):
    user_id: str | None = None


class TextTurnRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


def _stream_response(run: Callable[[Emit], Awaitable[TurnResult]]) -> StreamingResponse:
    async def events():
        queue: asyncio.Queue[dict] = asyncio.Queue(maxsize=12)

        async def produce():
            try:
                async with asyncio.timeout(180):
                    result = await run(queue.put)
                final = {"result": result.model_dump(mode="json")}
            except AppError as exc:
                final = exc.to_dict()
            except Exception:
                logging.getLogger(__name__).exception("Reply stream interrupted")
                final = AppError("The reply was interrupted. Please try again.").to_dict()
            await queue.put(final)

        task = asyncio.create_task(produce())
        try:
            while True:
                event = await queue.get()
                yield json.dumps(event, separators=(",", ":")) + "\n"
                if "result" in event or "error" in event:
                    break
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    return StreamingResponse(events(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@router.post("", status_code=201, response_model=Session)
async def start_session(
    service: ConversationServiceDep, body: StartSessionRequest | None = None
) -> Session:
    return await service.start_session(user_id=body.user_id if body else None)


@router.get("/{session_id}", response_model=Session)
async def get_session(session_id: str, service: ConversationServiceDep) -> Session:
    return await service.get_session(session_id)


@router.post("/{session_id}/turns", response_model=TurnResult)
async def create_audio_turn(
    session_id: str,
    service: ConversationServiceDep,
    file: UploadFile = File(..., description="User audio: wav, mp3, m4a, ogg, webm…"),
    stream: bool = False,
) -> TurnResult | StreamingResponse:
    audio = await file.read()
    args = (
        session_id,
        audio,
        file.filename or "audio",
        file.content_type or "application/octet-stream",
    )
    if stream:
        return _stream_response(lambda emit: service.handle_audio_turn(*args, emit=emit))
    return await service.handle_audio_turn(*args)


@router.post("/{session_id}/turns/text", response_model=TurnResult)
async def create_text_turn(
    session_id: str, body: TextTurnRequest, service: ConversationServiceDep, stream: bool = False
) -> TurnResult | StreamingResponse:
    if stream:
        return _stream_response(lambda emit: service.handle_text_turn(session_id, body.text, emit=emit))
    return await service.handle_text_turn(session_id, body.text)


@router.get("/{session_id}/turns/{turn_id}/audio")
async def get_assistant_audio(
    session_id: str, turn_id: str, service: ConversationServiceDep
) -> Response:
    data, audio_format = await service.get_turn_audio(session_id, turn_id)
    return _audio_response(data, audio_format)


@router.get("/{session_id}/turns/{turn_id}/audio/user")
async def get_user_audio(
    session_id: str, turn_id: str, service: ConversationServiceDep
) -> Response:
    """The user's own speech, normalised to 16 kHz mono WAV."""
    data, audio_format = await service.get_turn_audio(
        session_id, turn_id, speaker=Speaker.USER
    )
    return _audio_response(data, audio_format)


@router.get("/{session_id}/transcript", response_model=Transcript)
async def get_transcript(
    session_id: str, service: ConversationServiceDep, format: str = "json"
) -> Response | Transcript:
    """The complete conversation. `format=text` returns it as plain text."""
    transcript = await service.get_transcript(session_id)
    if format == "text":
        return Response(content=transcript.plain_text, media_type="text/plain")
    return transcript


def _audio_response(data: bytes, audio_format: str) -> Response:
    return Response(
        content=data,
        media_type=MEDIA_TYPES.get(audio_format, "application/octet-stream"),
    )


@router.post("/{session_id}/end", response_model=Session)
async def end_session(session_id: str, service: ConversationServiceDep) -> Session:
    return await service.end_session(session_id)
