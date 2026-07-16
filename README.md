# AstroPanel

A self-hosted **web control panel for [Astroneer](https://astroneer.space/) dedicated servers on Linux.**

The official Astroneer dedicated server is Windows-only and headless; on Linux
it's usually run under Wine via a launcher (e.g. AstroTuxLauncher) with **no UI**.
AstroPanel gives you the dashboard the Windows-only *AstroLauncher* had —
live status, players, console, saves, settings — for a Linux/Docker server, in
your browser and on your phone.

> Status: **early development.** Phase 1 (visibility) backend is functional.
> Not affiliated with System Era Softworks.

## Features

**Phase 1 — visibility** _(in progress)_
- Live server status (build, players online / max, uptime, FPS, save, address)
- Live player list with categories (Owner / Admin / Whitelisted / Pending / …)
- Recent server log
- Save list

**Phase 2 — control** _(planned)_
- Kick / ban / whitelist / set-admin
- Start / stop / restart + one-click game **update**
- Save backup / download / load / new game
- Server settings editor (`AstroServerSettings.ini`)

## How it works

```
Next.js UI ──HTTP/WS──> FastAPI backend ──┬── RCON console (TCP)  → status, players, commands
                                          ├── mounted Saved/ dir  → logs, saves, settings
                                          └── Docker API          → start/stop/restart/update
```

The backend talks to the server through a small **ServerAdapter** interface, so
new hosting styles can be added without touching the UI. The bundled reference is
`DockerAstroTuxAdapter` (AstroTuxLauncher-under-Wine in a Docker container).

The console client (`backend/astropanel/rcon.py`) is a **clean-room**
implementation of the Astroneer dedicated-server console protocol, derived by
black-box observation of a live server — **not** ported from any GPL-licensed
launcher — so AstroPanel is cleanly MIT-licensed.

## Security

The Astroneer console port has **no authentication of its own** and must never be
exposed to the internet. AstroPanel keeps it on the private Docker network and
gates its own API behind a bearer token. The recommended way to reach the panel is
over a private network (Tailscale / WireGuard) — do **not** publish it publicly.

## Quick start (reference Docker setup)

1. Find your server's console password (`ConsolePassword` in
   `Saved/Config/WindowsServer/AstroServerSettings.ini`).
2. `cp deploy/.env.example deploy/.env` and fill it in.
3. `docker compose -f deploy/docker-compose.yml up -d --build`
4. Reach the API at `http://<tailscale-host>:8000/api/status` (behind your token).

## Acknowledgements & prior art

AstroPanel builds on the existing Astroneer server community and is designed to
run *alongside* these tools, not replace them:

- **[AstroTuxLauncher](https://github.com/JoeJoeTV/AstroTuxLauncher)** (GPLv3) —
  runs the dedicated server under Wine on Linux. AstroPanel's reference adapter
  sits next to an AstroTuxLauncher-managed server, and the log you see in the
  panel's console is AstroTuxLauncher's own output.
- **[AstroLauncher](https://github.com/ricky-davis/AstroLauncher)** (MIT) — the
  Windows launcher whose web dashboard inspired what AstroPanel brings to Linux.

AstroPanel contains **no source code** from either project. Its console client is
a clean-room implementation of System Era's dedicated-server console protocol,
written from black-box observation of a live server — which is why AstroPanel is
independently MIT-licensed and not a derivative work. Thanks to both projects for
paving the way.

Astroneer and the Astroneer Dedicated Server are © System Era Softworks.
AstroPanel is an unofficial community tool, not affiliated with or endorsed by them.

## License

MIT — see [LICENSE](LICENSE).
