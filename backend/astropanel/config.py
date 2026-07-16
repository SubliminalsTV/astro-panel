"""Runtime configuration, entirely environment-driven (prefix ``ASTROPANEL_``).

Nothing here is hardcoded to a particular host so the same image runs for any
deployment. Copy ``deploy/.env.example`` to ``deploy/.env`` to set values.
"""
from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ASTROPANEL_", extra="ignore")

    # --- Astroneer console (RCON) ---
    rcon_host: str = "astroneer"
    rcon_port: int = 1234
    rcon_password: str = ""
    rcon_timeout: float = 5.0

    # --- Files: mount the server's Astroneer "Saved" directory here ---
    saved_dir: str = "/data/saved"

    # --- Writable backups directory (mount a host dir here) ---
    backup_dir: str = "/data/backups"

    # --- Reference adapter target (used for Phase 2 lifecycle control) ---
    container_name: str = "astroneer"
    # Seconds to let the server save + shut down cleanly on restart/stop.
    stop_timeout: int = 60

    # --- API auth: bearer token required on every request. Empty = OPEN (dev only). ---
    api_token: str = ""

    # --- CORS origin for the Next.js frontend ---
    frontend_origin: str = "http://localhost:3000"


settings = Settings()
