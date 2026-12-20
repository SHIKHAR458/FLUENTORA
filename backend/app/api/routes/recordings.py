import tempfile
from pathlib import Path
from typing import Annotated

import anyio
from fastapi import APIRouter, Depends, Request

from app.api.deps import RegistryDep, get_session_repository
from app.core.errors import AudioTooLargeError, InvalidAudioError, UnsupportedAudioFormatError
from app.services.recordings import FORMATS, MAX_BYTES, extract_speech, transcribe_recording
from app.sessions.repository import SessionRepository

router = APIRouter(prefix="/api/v1/recordings", tags=["recordings"])


@router.post("", status_code=201)
async def import_recording(
    request: Request, extension: str, registry: RegistryDep,
    sessions: Annotated[SessionRepository, Depends(get_session_repository)],
) -> dict[str, str]:
    """Receive one raw file. Limit bytes as they arrive, even without Content-Length."""
    extension = extension.lower()
    if extension not in FORMATS:
        raise UnsupportedAudioFormatError("Choose an MP4, WebM, MP3, WAV, M4A or OGG file.")
    length = request.headers.get("content-length")
    if length and int(length) > MAX_BYTES:
        raise AudioTooLargeError("Choose a recording up to 100 MB.")

    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / f"input.{extension}"
        size = 0
        async with await anyio.open_file(path, "wb") as file:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_BYTES:
                    raise AudioTooLargeError("Choose a recording up to 100 MB.")
                await file.write(chunk)
        if not size:
            raise InvalidAudioError("The file is empty.")
        # Wait for the worker before cleanup, including on cancellation.
        audio, duration = await anyio.to_thread.run_sync(extract_speech, path, extension)

    session_id = await transcribe_recording(audio, duration, registry.speech_to_text(), sessions)
    return {"session_id": session_id}
