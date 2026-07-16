"""Reference adapter: Astroneer run by AstroTuxLauncher (Wine) in a Docker container.

- status/players  -> the server console (RCON)
- logs/saves      -> the mounted "Saved" directory
- lifecycle (P2)  -> the Docker API (start/stop/restart/update)
"""
from __future__ import annotations

import asyncio
import re
from pathlib import Path
from typing import Any

import docker

from ..config import Settings
from ..rcon import AstroRcon
from .base import ServerAdapter

# AstroTuxLauncher colourises its stdout; strip ANSI SGR codes for the UI.
_ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


class DockerAstroTuxAdapter(ServerAdapter):
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.rcon = AstroRcon(
            settings.rcon_host,
            settings.rcon_port,
            settings.rcon_password,
            settings.rcon_timeout,
        )
        self.saved = Path(settings.saved_dir)
        self._docker: docker.DockerClient | None = None

    def _client(self) -> docker.DockerClient:
        if self._docker is None:
            self._docker = docker.from_env()
        return self._docker

    async def status(self) -> dict[str, Any]:
        stats = await self.rcon.statistics()
        return {
            "online": bool(stats),
            "build": stats.get("build"),
            "serverUrl": stats.get("serverURL"),
            "ownerName": stats.get("ownerName"),
            "saveGameName": stats.get("saveGameName"),
            "playersInGame": stats.get("playersInGame"),
            "maxInGamePlayers": stats.get("maxInGamePlayers"),
            "playersKnownToGame": stats.get("playersKnownToGame"),
            "uptimeSeconds": stats.get("secondsInGame"),
            "averageFps": stats.get("averageFPS"),
            "hasPassword": stats.get("hasServerPassword"),
            "enforcingWhitelist": stats.get("isEnforcingWhitelist"),
            "creativeMode": stats.get("creativeMode"),
        }

    async def players(self) -> list[dict[str, Any]]:
        return await self.rcon.list_players()

    async def recent_log(self, lines: int = 200) -> list[str]:
        """AstroTuxLauncher logs to stdout, so the container's log IS the live
        console stream. (The server's own Saved/Logs dir stays empty here.)"""

        def _read() -> list[str]:
            container = self._client().containers.get(self.settings.container_name)
            raw = container.logs(tail=lines).decode("utf-8", "replace")
            return [_ANSI.sub("", line).rstrip() for line in raw.splitlines()]

        return await asyncio.to_thread(_read)

    async def saves(self) -> list[dict[str, Any]]:
        directory = self.saved / "SaveGames"
        if not directory.is_dir():
            return []
        files = sorted(
            directory.glob("*.savegame"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        out: list[dict[str, Any]] = []
        for f in files:
            st = f.stat()
            out.append(
                {
                    "file": f.name,
                    "name": f.name.split("$", 1)[0],  # "SAVE_1$<timestamp>.savegame"
                    "sizeBytes": st.st_size,
                    "modified": int(st.st_mtime),
                }
            )
        return out

    async def close(self) -> None:
        await self.rcon.close()
        if self._docker is not None:
            self._docker.close()
            self._docker = None
