// Server-side proxy (BFF) to the AstroPanel backend. The bearer token lives here
// on the server and is never sent to the browser; the client fetches same-origin
// /api/astro/<path> and this handler forwards it to the FastAPI backend.

import { cookies } from "next/headers";
import { authEnabled, isValidSession, SESSION_COOKIE } from "@/lib/auth";

const API_BASE = process.env.ASTROPANEL_API_BASE ?? "http://astropanel:8000";
const API_TOKEN = process.env.ASTROPANEL_API_TOKEN ?? "";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  if (authEnabled()) {
    const jar = await cookies();
    if (!isValidSession(jar.get(SESSION_COOKIE)?.value)) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const { path } = await ctx.params;
  const search = new URL(req.url).search;
  const target = `${API_BASE}/api/${path.join("/")}${search}`;

  try {
    const res = await fetch(target, {
      headers: API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {},
      cache: "no-store",
    });
    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: {
        "content-type": res.headers.get("content-type") ?? "application/json",
      },
    });
  } catch {
    return Response.json({ error: "backend unreachable" }, { status: 502 });
  }
}
