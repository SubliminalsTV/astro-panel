"""Reference adapter: Astroneer run by AstroTuxLauncher (Wine) in a Docker container.

- status/players  -> the server console (RCON)
- logs/saves      -> the mounted "Saved" directory
- lifecycle (P2)  -> the Docker API (start/stop/restart/update)
"""
from __future__ import annotations

import asyncio
import re
import shutil
import time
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

    # --- control: Docker lifecycle ---

    async def restart(self) -> None:
        await asyncio.to_thread(
            lambda: self._container().restart(timeout=self.settings.stop_timeout)
        )

    async def stop(self) -> None:
        await asyncio.to_thread(
            lambda: self._container().stop(timeout=self.settings.stop_timeout)
        )

    async def start(self) -> None:
        await asyncio.to_thread(lambda: self._container().start())

    def _container(self):
        return self._client().containers.get(self.settings.container_name)

    # --- control: live game (console) ---

    async def save_game(self) -> None:
        await self.rcon.save_game()

    async def load_game(self, name: str) -> None:
        await self.rcon.load_game(name)

    async def new_game(self, name: str) -> None:
        await self.rcon.new_game(name)

    async def kick_player(self, guid: str) -> None:
        await self.rcon.kick(guid)

    async def set_player_category(self, player_name: str, category: str) -> None:
        await self.rcon.set_category(player_name, category)

    async def set_whitelist(self, enabled: bool) -> None:
        await self.rcon.set_deny_unlisted(enabled)

    # --- control: saves (files) ---

    async def backup_save(self) -> dict[str, Any]:
        def _do() -> dict[str, Any]:
            src = self.saved / "SaveGames"
            dest = Path(self.settings.backup_dir) / f"backup-{time.strftime('%Y-%m-%d-%H%M%S')}"
            dest.mkdir(parents=True, exist_ok=True)
            count = 0
            for f in src.glob("*.savegame"):
                shutil.copy2(f, dest / f.name)
                count += 1
            return {"backup": dest.name, "files": count}

        return await asyncio.to_thread(_do)

    async def list_backups(self) -> list[dict[str, Any]]:
        def _do() -> list[dict[str, Any]]:
            base = Path(self.settings.backup_dir)
            if not base.is_dir():
                return []
            out: list[dict[str, Any]] = []
            for d in sorted(base.glob("backup-*"), key=lambda p: p.stat().st_mtime, reverse=True):
                if d.is_dir():
                    out.append(
                        {
                            "name": d.name,
                            "files": len(list(d.glob("*.savegame"))),
                            "modified": int(d.stat().st_mtime),
                        }
                    )
            return out

        return await asyncio.to_thread(_do)

    def save_path(self, filename: str) -> Path | None:
        """Resolve a save filename for download, guarding against path traversal."""
        if "/" in filename or "\\" in filename or ".." in filename:
            return None
        if not filename.endswith(".savegame"):
            return None
        path = self.saved / "SaveGames" / filename
        return path if path.is_file() else None

    # --- control: settings (edit the .ini while the server is stopped) ---

    _SETTINGS_INI = ("Config", "WindowsServer", "AstroServerSettings.ini")

    async def read_settings(self) -> dict[str, str]:
        def _do() -> dict[str, str]:
            ini = self.saved.joinpath(*self._SETTINGS_INI)
            out: dict[str, str] = {}
            if ini.is_file():
                for line in ini.read_text("utf-8", "replace").splitlines():
                    s = line.strip()
                    if "=" in s and not s.startswith("["):
                        key, val = s.split("=", 1)
                        out[key.strip()] = val.strip()
            return out

        return await asyncio.to_thread(_do)

    async def write_settings(self, updates: dict[str, str]) -> None:
        def _do() -> None:
            container = self._container()
            container.stop(timeout=self.settings.stop_timeout)
            try:
                self._apply_settings(updates)
            finally:
                container.start()

        await asyncio.to_thread(_do)

    def _apply_settings(self, updates: dict[str, str]) -> None:
        ini = self.saved.joinpath(*self._SETTINGS_INI)
        remaining = dict(updates)
        out: list[str] = []
        for line in ini.read_text("utf-8", "replace").splitlines():
            s = line.strip()
            if "=" in s and not s.startswith("["):
                key = s.split("=", 1)[0].strip()
                if key in remaining:
                    out.append(f"{key}={remaining.pop(key)}")
                    continue
            out.append(line)
        for key, val in remaining.items():
            out.append(f"{key}={val}")
        ini.write_text("\n".join(out) + "\n", "utf-8")

    async def close(self) -> None:
        await self.rcon.close()
        if self._docker is not None:
            self._docker.close()
            self._docker = None
