"""AstroPanel FastAPI app -- Phase 1 (read-only visibility) endpoints."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

from . import __version__
from .adapters.docker_astrotux import DockerAstroTuxAdapter
from .config import settings

# Player categories the UI is allowed to assign (Owner/Pending are managed by
# the game itself, not set here).
ALLOWED_CATEGORIES = {"Whitelisted", "Blacklisted", "Admin", "Unlisted"}

# Settings keys the editor may write. Anything else is rejected so the UI can't
# scribble arbitrary/unsafe values into the .ini.
EDITABLE_SETTINGS = {
    "ServerName",
    "ServerPassword",
    "OwnerName",
    "MaxServerFramerate",
    "MaxServerIdleFramerate",
    "AutoSaveGameInterval",
    "BackupSaveGamesInterval",
    "PlayerActivityTimeout",
    "DenyUnlistedPlayers",
    "bLoadAutoSave",
}

adapter = DockerAstroTuxAdapter(settings)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await adapter.close()


app = FastAPI(title="AstroPanel", version=__version__, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_methods=["*"],
    allow_headers=["*"],
)


async def require_token(authorization: str | None = Header(default=None)) -> None:
    if not settings.api_token:
        return  # open mode -- dev only; set ASTROPANEL_API_TOKEN in production
    if authorization != f"Bearer {settings.api_token}":
        raise HTTPException(status_code=401, detail="unauthorized")


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "app": "astropanel", "version": __version__}


@app.get("/api/status", dependencies=[Depends(require_token)])
async def status() -> dict:
    return await adapter.status()


@app.get("/api/players", dependencies=[Depends(require_token)])
async def players() -> list[dict]:
    return await adapter.players()


@app.get("/api/logs", dependencies=[Depends(require_token)])
async def logs(lines: int = 200) -> dict:
    return {"lines": await adapter.recent_log(lines)}


@app.get("/api/saves", dependencies=[Depends(require_token)])
async def saves() -> list[dict]:
    return await adapter.saves()


# ── control (Phase 2) ─────────────────────────────────────────────────────────

OK = {"ok": True}


class NameBody(BaseModel):
    name: str


class KickBody(BaseModel):
    guid: str


class CategoryBody(BaseModel):
    name: str
    category: str


class WhitelistBody(BaseModel):
    enabled: bool


class SettingsBody(BaseModel):
    updates: dict[str, str]


@app.post("/api/server/restart", dependencies=[Depends(require_token)])
async def server_restart() -> dict:
    await adapter.restart()
    return OK


@app.post("/api/server/stop", dependencies=[Depends(require_token)])
async def server_stop() -> dict:
    await adapter.stop()
    return OK


@app.post("/api/server/start", dependencies=[Depends(require_token)])
async def server_start() -> dict:
    await adapter.start()
    return OK


@app.post("/api/game/save", dependencies=[Depends(require_token)])
async def game_save() -> dict:
    await adapter.save_game()
    return OK


@app.post("/api/game/load", dependencies=[Depends(require_token)])
async def game_load(body: NameBody) -> dict:
    await adapter.load_game(body.name)
    return OK


@app.post("/api/game/new", dependencies=[Depends(require_token)])
async def game_new(body: NameBody) -> dict:
    await adapter.new_game(body.name)
    return OK


@app.post("/api/game/whitelist", dependencies=[Depends(require_token)])
async def game_whitelist(body: WhitelistBody) -> dict:
    await adapter.set_whitelist(body.enabled)
    return OK


@app.post("/api/players/kick", dependencies=[Depends(require_token)])
async def players_kick(body: KickBody) -> dict:
    await adapter.kick_player(body.guid)
    return OK


@app.post("/api/players/category", dependencies=[Depends(require_token)])
async def players_category(body: CategoryBody) -> dict:
    if body.category not in ALLOWED_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"category must be one of {sorted(ALLOWED_CATEGORIES)}")
    if not body.name:
        raise HTTPException(status_code=400, detail="player has no name to target (unnamed/pending players can only be kicked)")
    await adapter.set_player_category(body.name, body.category)
    return OK


@app.post("/api/saves/backup", dependencies=[Depends(require_token)])
async def saves_backup() -> dict:
    return await adapter.backup_save()


@app.get("/api/saves/backups", dependencies=[Depends(require_token)])
async def saves_backups() -> list[dict]:
    return await adapter.list_backups()


@app.get("/api/saves/download", dependencies=[Depends(require_token)])
async def saves_download(file: str) -> FileResponse:
    path = adapter.save_path(file)
    if path is None:
        raise HTTPException(status_code=404, detail="save not found")
    return FileResponse(path, filename=file, media_type="application/octet-stream")


@app.get("/api/settings", dependencies=[Depends(require_token)])
async def settings_get() -> dict:
    return await adapter.read_settings()


@app.put("/api/settings", dependencies=[Depends(require_token)])
async def settings_put(body: SettingsBody) -> dict:
    bad = set(body.updates) - EDITABLE_SETTINGS
    if bad:
        raise HTTPException(status_code=400, detail=f"not editable: {sorted(bad)}")
    await adapter.write_settings(body.updates)
    return OK
