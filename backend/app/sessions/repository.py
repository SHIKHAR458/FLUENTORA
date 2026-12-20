from typing import Protocol, runtime_checkable

from app.models import Session


@runtime_checkable
class SessionRepository(Protocol):
    """Shared interface for in-memory and database session storage."""

    async def create(self, session: Session) -> Session: ...

    async def get(self, session_id: str) -> Session | None: ...

    async def save(self, session: Session) -> Session: ...
