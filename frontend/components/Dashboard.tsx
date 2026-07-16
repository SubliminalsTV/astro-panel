"use client";

import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Player, SaveInfo, ServerStatus } from "@/lib/types";
import { formatBytes, formatUptime, timeAgo } from "@/lib/format";
import {
  ClockIcon,
  GaugeIcon,
  SaveIcon,
  ServerIcon,
  TerminalIcon,
  UsersIcon,
} from "@/components/icons";

const REFRESH_MS = 5000;

interface Backup {
  name: string;
  files: number;
  modified: number;
}

const SETTINGS_FIELDS: { key: string; label: string; type: "text" | "number" }[] = [
  { key: "ServerName", label: "Server name", type: "text" },
  { key: "ServerPassword", label: "Server password", type: "text" },
  { key: "OwnerName", label: "Owner name", type: "text" },
  { key: "MaxServerFramerate", label: "Max FPS", type: "number" },
  { key: "AutoSaveGameInterval", label: "Autosave interval (s)", type: "number" },
  { key: "BackupSaveGamesInterval", label: "Backup interval (s)", type: "number" },
  { key: "PlayerActivityTimeout", label: "Player timeout (s)", type: "number" },
];

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`/api/astro/${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

async function post(path: string, body?: unknown): Promise<void> {
  const res = await fetch(`/api/astro/${path}`, {
    method: "POST",
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let detail = `${res.status}`;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {}
    throw new Error(detail);
  }
}

async function put(path: string, body: unknown): Promise<void> {
  const res = await fetch(`/api/astro/${path}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = `${res.status}`;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {}
    throw new Error(detail);
  }
}

export function Dashboard() {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [saves, setSaves] = useState<SaveInfo[]>([]);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, p, sv, bk, lg] = await Promise.all([
        get<ServerStatus>("status"),
        get<Player[]>("players"),
        get<SaveInfo[]>("saves"),
        get<Backup[]>("saves/backups"),
        get<{ lines: string[] }>("logs?lines=150"),
      ]);
      setStatus(s);
      setPlayers(p);
      setSaves(sv);
      setBackups(bk);
      setLogs(lg.lines);
      setError(null);
      setUpdatedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const flash = useCallback((msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const act = useCallback(
    async (key: string, label: string, fn: () => Promise<void>, confirmMsg?: string) => {
      if (confirmMsg && !window.confirm(confirmMsg)) return;
      setBusy(key);
      try {
        await fn();
        flash(`${label} ✓`, true);
        await refresh();
      } catch (e) {
        flash(`${label} failed: ${e instanceof Error ? e.message : "error"}`, false);
      } finally {
        setBusy(null);
      }
    },
    [flash, refresh],
  );

  const online = status?.online ?? false;

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  function copyConnect() {
    const info = status?.serverUrl ?? "";
    navigator.clipboard?.writeText(info).then(
      () => flash("Address copied", true),
      () => flash("Copy failed", false),
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-semibold tracking-tight sm:text-3xl">
            Astro<span className="text-primary">Panel</span>
          </h1>
          <button
            onClick={copyConnect}
            className="mt-1 text-sm text-on-surface-variant underline-offset-2 hover:text-primary hover:underline"
            title="Copy connect address"
          >
            {status?.serverUrl ?? "Astroneer dedicated server"}
          </button>
        </div>
        <StatusPill online={online} />
      </header>

      {error && (
        <div className="rounded-lg border border-error/40 bg-error/10 px-4 py-3 text-sm text-error">
          Couldn&apos;t reach the server: {error}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <StatCard
          icon={<UsersIcon />}
          label="Players"
          value={`${status?.playersInGame ?? "—"} / ${status?.maxInGamePlayers ?? "—"}`}
          accent
        />
        <StatCard icon={<ClockIcon />} label="Uptime" value={formatUptime(status?.uptimeSeconds)} />
        <StatCard
          icon={<GaugeIcon />}
          label="Avg FPS"
          value={status?.averageFps != null ? status.averageFps.toFixed(1) : "—"}
        />
        <StatCard icon={<ServerIcon />} label="Build" value={status?.build ?? "—"} />
        <StatCard icon={<SaveIcon />} label="Save" value={status?.saveGameName ?? "—"} />
        <StatCard icon={<UsersIcon />} label="Known" value={`${status?.playersKnownToGame ?? "—"}`} />
        <StatCard icon={<ServerIcon />} label="Password" value={status?.hasPassword ? "On" : "Off"} />
        <StatCard
          icon={<ServerIcon />}
          label="Whitelist"
          value={status?.enforcingWhitelist ? "On" : "Off"}
        />
      </section>

      {/* Server controls */}
      <Panel title="Controls" icon={<ServerIcon />}>
        <div className="flex flex-wrap gap-2">
          <Btn busy={busy === "save"} onClick={() => act("save", "Save", () => post("game/save"))}>
            Save now
          </Btn>
          <Btn busy={busy === "backup"} onClick={() => act("backup", "Backup", () => post("saves/backup"))}>
            Back up save
          </Btn>
          <Btn
            busy={busy === "whitelist"}
            onClick={() =>
              act("whitelist", "Whitelist toggle", () =>
                post("game/whitelist", { enabled: !status?.enforcingWhitelist }),
              )
            }
          >
            Whitelist: {status?.enforcingWhitelist ? "On" : "Off"}
          </Btn>
          <Btn
            variant="warn"
            busy={busy === "restart"}
            onClick={() =>
              act(
                "restart",
                "Restart",
                () => post("server/restart"),
                "Restart the server? It updates to the latest build and is offline for ~1–2 minutes.",
              )
            }
          >
            Restart &amp; update
          </Btn>
          {online ? (
            <Btn
              variant="danger"
              busy={busy === "stop"}
              onClick={() =>
                act("stop", "Stop", () => post("server/stop"), "Stop the server? Players will be disconnected.")
              }
            >
              Stop
            </Btn>
          ) : (
            <Btn variant="primary" busy={busy === "start"} onClick={() => act("start", "Start", () => post("server/start"))}>
              Start
            </Btn>
          )}
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Players" icon={<UsersIcon />} count={players.length}>
          {players.length === 0 ? (
            <Empty>No players known to the server.</Empty>
          ) : (
            <ul className="flex flex-col divide-y divide-outline-variant/40">
              {players.map((pl) => (
                <li key={pl.playerGuid} className="flex flex-wrap items-center gap-2 py-2.5">
                  <span
                    className={clsx(
                      "h-2 w-2 shrink-0 rounded-full",
                      pl.inGame ? "bg-emerald-400" : "bg-outline",
                    )}
                  />
                  <span className="mr-auto truncate text-sm">
                    {pl.playerName || <span className="italic text-on-surface-variant">unnamed</span>}
                  </span>
                  <CategoryBadge category={pl.playerCategory} />
                  {pl.playerName && (
                    <select
                      aria-label="Set category"
                      disabled={busy === `cat-${pl.playerGuid}`}
                      value=""
                      onChange={(e) => {
                        const category = e.target.value;
                        if (!category) return;
                        act(
                          `cat-${pl.playerGuid}`,
                          `Set ${pl.playerName} → ${category}`,
                          () => post("players/category", { name: pl.playerName, category }),
                          category === "Blacklisted"
                            ? `Ban ${pl.playerName}?`
                            : undefined,
                        );
                      }}
                      className="rounded-md border border-outline-variant bg-surface-container-lowest px-1.5 py-1 text-xs outline-none"
                    >
                      <option value="">Set…</option>
                      <option value="Whitelisted">Whitelist</option>
                      <option value="Admin">Admin</option>
                      <option value="Unlisted">Unlist</option>
                      <option value="Blacklisted">Ban</option>
                    </select>
                  )}
                  <Btn
                    small
                    variant="danger"
                    busy={busy === `kick-${pl.playerGuid}`}
                    onClick={() =>
                      act(
                        `kick-${pl.playerGuid}`,
                        "Kick",
                        () => post("players/kick", { guid: pl.playerGuid }),
                        `Kick ${pl.playerName || "this player"}?`,
                      )
                    }
                  >
                    Kick
                  </Btn>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Saves" icon={<SaveIcon />} count={saves.length}>
          <div className="mb-3 flex flex-wrap gap-2">
            <Btn small busy={busy === "backup2"} onClick={() => act("backup2", "Backup", () => post("saves/backup"))}>
              Back up now
            </Btn>
            <Btn
              small
              variant="warn"
              busy={busy === "new"}
              onClick={() => {
                const name = window.prompt("New save name?");
                if (!name) return;
                act(
                  "new",
                  "New game",
                  () => post("game/new", { name }),
                  `Start a NEW world "${name}"? The current world is left on disk but the server switches away from it.`,
                );
              }}
            >
              New game
            </Btn>
          </div>
          {saves.length === 0 ? (
            <Empty>No save games found.</Empty>
          ) : (
            <ul className="flex flex-col divide-y divide-outline-variant/40">
              {saves.map((sv) => (
                <li key={sv.file} className="flex flex-wrap items-center gap-2 py-2.5">
                  <span className="mr-auto truncate text-sm">
                    {sv.name}
                    <span className="ml-2 text-xs text-on-surface-variant">
                      {formatBytes(sv.sizeBytes)} · {timeAgo(sv.modified)}
                    </span>
                  </span>
                  <a
                    href={`/api/astro/saves/download?file=${encodeURIComponent(sv.file)}`}
                    className="rounded-md border border-outline-variant px-2 py-1 text-xs hover:border-primary hover:text-primary"
                  >
                    Download
                  </a>
                  <Btn
                    small
                    variant="warn"
                    busy={busy === `load-${sv.file}`}
                    onClick={() =>
                      act(
                        `load-${sv.file}`,
                        `Load ${sv.name}`,
                        () => post("game/load", { name: sv.name }),
                        `Switch the active world to "${sv.name}"? The current world auto-saves first.`,
                      )
                    }
                  >
                    Load
                  </Btn>
                </li>
              ))}
            </ul>
          )}
          {backups.length > 0 && (
            <p className="mt-3 text-xs text-on-surface-variant">
              {backups.length} backup{backups.length === 1 ? "" : "s"} · newest {timeAgo(backups[0].modified)}
            </p>
          )}
        </Panel>
      </div>

      <SettingsEditor busy={busy} act={act} />

      <Panel title="Console" icon={<TerminalIcon />}>
        <p className="mb-2 text-xs text-on-surface-variant">Server log, via AstroTuxLauncher.</p>
        <Console lines={logs} />
      </Panel>

      <footer className="flex items-center justify-center gap-3 pb-6 text-center text-xs text-on-surface-variant">
        <span>
          {updatedAt
            ? `Updated ${timeAgo(updatedAt / 1000)} · auto-refreshes every ${REFRESH_MS / 1000}s`
            : "Connecting…"}
        </span>
        <button onClick={signOut} className="underline-offset-2 transition hover:text-primary hover:underline">
          Sign out
        </button>
      </footer>

      {toast && (
        <div
          className={clsx(
            "fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2.5 text-sm shadow-lg",
            toast.ok
              ? "border-emerald-500/40 bg-surface-container-high text-emerald-300"
              : "border-error/40 bg-surface-container-high text-error",
          )}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

type ActFn = (
  key: string,
  label: string,
  fn: () => Promise<void>,
  confirmMsg?: string,
) => Promise<void>;

function SettingsEditor({ busy, act }: { busy: string | null; act: ActFn }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string> | null>(null);

  async function load() {
    if (!open && !form) {
      try {
        setForm(await get<Record<string, string>>("settings"));
      } catch {
        setForm({});
      }
    }
    setOpen((o) => !o);
  }

  return (
    <section className="rounded-xl border border-outline-variant/40 bg-surface-container-low/60 p-4 sm:p-5">
      <button onClick={load} className="flex w-full items-center gap-2 [&_svg]:h-4 [&_svg]:w-4">
        <span className="text-primary">
          <ServerIcon />
        </span>
        <h2 className="font-headline text-sm font-semibold uppercase tracking-wide">Settings</h2>
        <span className="ml-auto text-xs text-on-surface-variant">{open ? "Hide" : "Edit"}</span>
      </button>

      {open && form && (
        <div className="mt-4 flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {SETTINGS_FIELDS.map((f) => (
              <label key={f.key} className="flex flex-col gap-1">
                <span className="text-xs text-on-surface-variant">{f.label}</span>
                <input
                  type={f.type}
                  value={form[f.key] ?? ""}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </label>
            ))}
          </div>
          <div>
            <Btn
              variant="warn"
              busy={busy === "settings"}
              onClick={() => {
                const updates: Record<string, string> = {};
                for (const f of SETTINGS_FIELDS) if (form[f.key] != null) updates[f.key] = form[f.key];
                act(
                  "settings",
                  "Save settings",
                  () => put("settings", { updates }),
                  "Save settings? The server stops, applies them, and starts again (~1–2 min).",
                );
              }}
            >
              Save settings &amp; restart
            </Btn>
          </div>
        </div>
      )}
    </section>
  );
}

function Btn({
  onClick,
  busy,
  disabled,
  small,
  variant = "default",
  children,
}: {
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
  small?: boolean;
  variant?: "default" | "primary" | "warn" | "danger";
  children: React.ReactNode;
}) {
  const variants: Record<string, string> = {
    default: "border-outline-variant hover:border-primary hover:text-primary",
    primary: "border-primary bg-primary text-on-primary hover:opacity-90",
    warn: "border-primary/50 text-primary hover:bg-primary/10",
    danger: "border-error/50 text-error hover:bg-error/10",
  };
  return (
    <button
      onClick={onClick}
      disabled={busy || disabled}
      className={clsx(
        "rounded-lg border font-medium transition disabled:opacity-50",
        small ? "px-2 py-1 text-xs" : "px-3 py-2 text-sm",
        variants[variant],
      )}
    >
      {busy ? "…" : children}
    </button>
  );
}

function StatusPill({ online }: { online: boolean }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium",
        online
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
          : "border-error/30 bg-error/10 text-error",
      )}
    >
      <span className={clsx("h-2 w-2 rounded-full", online ? "animate-pulse bg-emerald-400" : "bg-error")} />
      {online ? "Online" : "Offline"}
    </span>
  );
}

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="glass-card flex flex-col gap-1.5 rounded-xl p-3.5">
      <div className="flex items-center gap-1.5 text-on-surface-variant [&_svg]:h-4 [&_svg]:w-4">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div
        className={clsx(
          "truncate font-headline text-lg font-semibold",
          accent ? "text-primary" : "text-on-surface",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function Panel({
  title,
  icon,
  count,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-outline-variant/40 bg-surface-container-low/60 p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2 [&_svg]:h-4 [&_svg]:w-4">
        <span className="text-primary">{icon}</span>
        <h2 className="font-headline text-sm font-semibold uppercase tracking-wide">{title}</h2>
        {count != null && (
          <span className="ml-auto rounded-full bg-surface-container-high px-2 py-0.5 text-xs text-on-surface-variant">
            {count}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-on-surface-variant">{children}</p>;
}

const CATEGORY_STYLES: Record<string, string> = {
  Owner: "border-primary/40 bg-primary/10 text-primary",
  Admin: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  Whitelisted: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  Pending: "border-outline/40 bg-surface-container-high text-on-surface-variant",
  Blacklisted: "border-error/40 bg-error/10 text-error",
  Unlisted: "border-outline/40 bg-surface-container-high text-on-surface-variant",
};

function CategoryBadge({ category }: { category: string }) {
  const cls = CATEGORY_STYLES[category] ?? CATEGORY_STYLES.Unlisted;
  return (
    <span className={clsx("shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium", cls)}>
      {category}
    </span>
  );
}

function Console({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [lines]);
  return (
    <div
      ref={ref}
      className="max-h-80 overflow-y-auto rounded-lg bg-surface-container-lowest p-3 font-mono text-xs leading-relaxed text-on-surface-variant"
    >
      {lines.length === 0 ? (
        <span className="text-on-surface-variant/60">No console output yet.</span>
      ) : (
        lines.map((line, i) => (
          <div key={i} className="whitespace-pre-wrap break-words">
            {line}
          </div>
        ))
      )}
    </div>
  );
}
