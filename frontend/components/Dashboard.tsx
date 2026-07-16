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

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`/api/astro/${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

export function Dashboard() {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [saves, setSaves] = useState<SaveInfo[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, p, sv, lg] = await Promise.all([
        get<ServerStatus>("status"),
        get<Player[]>("players"),
        get<SaveInfo[]>("saves"),
        get<{ lines: string[] }>("logs?lines=150"),
      ]);
      setStatus(s);
      setPlayers(p);
      setSaves(sv);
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

  const online = status?.online ?? false;

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-semibold tracking-tight sm:text-3xl">
            Astro<span className="text-primary">Panel</span>
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            {status?.serverUrl ?? "Astroneer dedicated server"}
          </p>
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Players" icon={<UsersIcon />} count={players.length}>
          {players.length === 0 ? (
            <Empty>No players known to the server.</Empty>
          ) : (
            <ul className="flex flex-col divide-y divide-outline-variant/40">
              {players.map((pl) => (
                <li key={pl.playerGuid} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={clsx(
                        "h-2 w-2 shrink-0 rounded-full",
                        pl.inGame ? "bg-emerald-400" : "bg-outline",
                      )}
                    />
                    <span className="truncate text-sm">
                      {pl.playerName || (
                        <span className="italic text-on-surface-variant">unnamed</span>
                      )}
                    </span>
                  </div>
                  <CategoryBadge category={pl.playerCategory} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Saves" icon={<SaveIcon />} count={saves.length}>
          {saves.length === 0 ? (
            <Empty>No save games found.</Empty>
          ) : (
            <ul className="flex flex-col divide-y divide-outline-variant/40">
              {saves.map((sv) => (
                <li key={sv.file} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="truncate text-sm">{sv.name}</span>
                  <span className="shrink-0 text-xs text-on-surface-variant">
                    {formatBytes(sv.sizeBytes)} · {timeAgo(sv.modified)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Console" icon={<TerminalIcon />}>
        <Console lines={logs} />
      </Panel>

      <footer className="flex items-center justify-center gap-3 pb-6 text-center text-xs text-on-surface-variant">
        <span>
          {updatedAt
            ? `Updated ${timeAgo(updatedAt / 1000)} · auto-refreshes every ${REFRESH_MS / 1000}s`
            : "Connecting…"}
        </span>
        <button
          onClick={signOut}
          className="underline-offset-2 transition hover:text-primary hover:underline"
        >
          Sign out
        </button>
      </footer>
    </div>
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
      <span
        className={clsx(
          "h-2 w-2 rounded-full",
          online ? "animate-pulse bg-emerald-400" : "bg-error",
        )}
      />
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
    <span
      className={clsx("shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium", cls)}
    >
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
