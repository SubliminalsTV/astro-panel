"""The interface every hosting backend implements.

Implement ``ServerAdapter`` to support a new way of running an Astroneer server
(bare metal, a different launcher, a remote host, ...) without changing the API
or UI. The bundled reference implementation is
``adapters.docker_astrotux.DockerAstroTuxAdapter``.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class ServerAdapter(ABC):
    @abstractmethod
    async def status(self) -> dict[str, Any]:
        """Normalized server status (online, build, players, uptime, ...)."""

    @abstractmethod
    async def players(self) -> list[dict[str, Any]]:
        """Currently known players with guid, name, category, inGame."""

    @abstractmethod
    async def recent_log(self, lines: int = 200) -> list[str]:
        """The last ``lines`` lines of the server log."""

    @abstractmethod
    async def saves(self) -> list[dict[str, Any]]:
        """Available save games (file, name, size, modified epoch)."""

    async def close(self) -> None:
        """Release any held resources. Override if needed."""
        return None
