"""Clean-room async client for the Astroneer Dedicated Server console ("RCON").

The wire protocol below was derived by black-box observation of a live 1.42.x
dedicated server -- it is NOT ported or adapted from any GPL-licensed launcher
(AstroTuxLauncher, etc.), so this module stays under AstroPanel's MIT license.

Observed protocol:
  * Plain TCP to the console port (default 1234), bound inside the server's
    container/host -- never expose it publicly.
  * Optionally authenticate once after connecting by sending
    ``<ConsolePassword>\n``; the server sends no acknowledgement.
  * Send a command as UTF-8 terminated by ``\n`` (0x0A). Command names
    (``DSServerStatistics``, ``DSListPlayers``, ...) are System Era's documented
    dedicated-server console API.
  * The server replies with a single JSON object terminated by ``\r\n``.
    (Some mutating commands reply with nothing -- handled in the P2 methods.)
"""
from __future__ import annotations

import asyncio
import json
from typing import Any, Optional


class AstroRconError(Exception):
    """Raised when a console command fails or returns unparseable data."""


class AstroRcon:
    def __init__(
        self,
        host: str,
        port: int = 1234,
        password: str = "",
        timeout: float = 5.0,
    ) -> None:
        self.host = host
        self.port = port
        self.password = password
        self.timeout = timeout
        self._reader: Optional[asyncio.StreamReader] = None
        self._writer: Optional[asyncio.StreamWriter] = None
        self._lock = asyncio.Lock()

    async def _ensure(self) -> None:
        if self._writer is not None and not self._writer.is_closing():
            return
        self._reader, self._writer = await asyncio.wait_for(
            asyncio.open_connection(self.host, self.port), self.timeout
        )
        if self.password:
            self._writer.write((self.password + "\n").encode())
            await self._writer.drain()

    async def _close(self) -> None:
        writer, self._reader, self._writer = self._writer, None, None
        if writer is not None:
            try:
                writer.close()
            except Exception:
                pass

    async def raw(self, command: str) -> str:
        """Send one command and return the stripped response line."""
        async with self._lock:
            last: Exception | None = None
            for attempt in (1, 2):  # one transparent reconnect on a stale socket
                try:
                    await self._ensure()
                    assert self._writer is not None and self._reader is not None
                    self._writer.write((command + "\n").encode())
                    await self._writer.drain()
                    data = await asyncio.wait_for(
                        self._reader.readuntil(b"\r\n"), self.timeout
                    )
                    return data.decode("utf-8", "replace").strip()
                except (
                    asyncio.IncompleteReadError,
                    asyncio.TimeoutError,
                    ConnectionError,
                    OSError,
                ) as exc:
                    last = exc
                    await self._close()
            raise AstroRconError(f"{command!r} failed: {last!r}") from last

    async def json(self, command: str) -> Any:
        raw = await self.raw(command)
        if not raw:
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError as exc:
            raise AstroRconError(
                f"{command!r} returned non-JSON: {raw[:200]!r}"
            ) from exc

    # --- read-only commands (Phase 1) ---

    async def statistics(self) -> dict:
        return await self.json("DSServerStatistics") or {}

    async def list_players(self) -> list[dict]:
        data = await self.json("DSListPlayers")
        return (data or {}).get("playerInfo", [])

    # --- mutating commands (Phase 2) ---
    #
    # These use a dedicated one-shot connection: most reply with nothing, and
    # isolating them keeps the persistent polling socket in sync.

    async def fire(self, command: str) -> str:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(self.host, self.port), self.timeout
        )
        try:
            if self.password:
                writer.write((self.password + "\n").encode())
                await writer.drain()
            writer.write((command + "\n").encode())
            await writer.drain()
            try:
                data = await asyncio.wait_for(reader.read(65535), 2.0)
                return data.decode("utf-8", "replace").strip()
            except asyncio.TimeoutError:
                return ""
        finally:
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass

    async def save_game(self) -> None:
        await self.fire("DSSaveGame")

    async def shutdown(self) -> None:
        await self.fire("DSServerShutdown")

    async def new_game(self, name: str) -> None:
        await self.fire(f"DSNewGame {name}")

    async def load_game(self, name: str) -> None:
        await self.fire(f"DSLoadGame {name}")

    async def kick(self, guid: str) -> None:
        await self.fire(f"DSKickPlayerGuid {guid}")

    async def set_category(self, player_name: str, category: str) -> None:
        await self.fire(f"DSSetPlayerCategoryForPlayerName {player_name} {category}")

    async def set_deny_unlisted(self, deny: bool) -> None:
        await self.fire(f"DSSetDenyUnlisted {'true' if deny else 'false'}")

    async def close(self) -> None:
        async with self._lock:
            await self._close()


if __name__ == "__main__":
    import os

    async def _selftest() -> None:
        client = AstroRcon(
            os.environ.get("ASTRO_RCON_HOST", "astroneer"),
            int(os.environ.get("ASTRO_RCON_PORT", "1234")),
            os.environ.get("ASTRO_RCON_PASSWORD", ""),
        )
        print("statistics:", json.dumps(await client.statistics(), indent=2))
        print("players:", json.dumps(await client.list_players(), indent=2))
        await client.close()

    asyncio.run(_selftest())
