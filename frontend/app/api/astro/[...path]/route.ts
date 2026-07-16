// Server-side proxy (BFF) to the AstroPanel backend. The bearer token lives here
// on the server and is never sent to the browser; the client calls same-origin
// /api/astro/<path> and this handler forwards it (GET/POST/PUT + body) to the
// FastAPI backend, requiring a valid app session when auth is enabled.
import { cookies } from "next/headers";
import { authEnabled, isValidSession, SESSION_COOKIE } from "@/lib/auth";

const API_BASE = process.env.ASTROPANEL_API_BASE ?? "http://astropanel:8000";
const API_TOKEN = process.env.ASTROPANEL_API_TOKEN ?? "";

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  if (authEnabled()) {
    const jar = await cookies();
    if (!isValidSession(jar.get(SESSION_COOKIE)?.value)) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const { path } = await ctx.params;
  const search = new URL(req.url).search;
  const target = `${API_BASE}/api/${path.join("/")}${search}`;

  const headers: Record<string, string> = {};
  if (API_TOKEN) headers.Authorization = `Bearer ${API_TOKEN}`;

  const init: RequestInit = { method: req.method, headers, cache: "no-store" };
  if (req.method !== "GET" && req.method !== "HEAD") {
    const body = await req.text();
    if (body) {
      init.body = body;
      headers["content-type"] = "application/json";
    }
  }

  try {
    const res = await fetch(target, init);
    const buf = await res.arrayBuffer();
    const out = new Headers();
    const ct = res.headers.get("content-type");
    const cd = res.headers.get("content-disposition");
    if (ct) out.set("content-type", ct);
    if (cd) out.set("content-disposition", cd);
    return new Response(buf, { status: res.status, headers: out });
  } catch {
    return Response.json({ error: "backend unreachable" }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
