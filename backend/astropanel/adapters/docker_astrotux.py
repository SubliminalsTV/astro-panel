"""Reference adapter: Astroneer run by AstroTuxLauncher (Wine) in a Docker container.

- status/players  -> the server console (RCON)
- logs/saves      -> the mounted "Saved" directory
- lifecycle (P2)  -> the Docker API (start/stop/restart/update)
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from ..config import Settings
from ..rcon import AstroRcon
from .base import ServerAdapter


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
        newest = _newest(self.saved / "Logs", "*.log")
        return _tail(newest, lines) if newest else []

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


def _newest(directory: Path, pattern: str) -> Path | None:
    if not directory.is_dir():
        return None
    files = list(directory.glob(pattern))
    return max(files, key=lambda p: p.stat().st_mtime) if files else None


def _tail(path: Path, lines: int, max_bytes: int = 262_144) -> list[str]:
    """Return the last ``lines`` lines, reading at most ``max_bytes`` from the end."""
    with path.open("rb") as fh:
        fh.seek(0, os.SEEK_END)
        size = fh.tell()
        fh.seek(max(0, size - max_bytes))
        data = fh.read()
    return data.decode("utf-8", "replace").splitlines()[-lines:]
