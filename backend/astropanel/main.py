"""AstroPanel FastAPI app -- Phase 1 (read-only visibility) endpoints."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .adapters.docker_astrotux import DockerAstroTuxAdapter
from .config import settings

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
