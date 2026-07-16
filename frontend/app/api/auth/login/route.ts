import { cookies } from "next/headers";
import { passwordOk, sessionToken, SESSION_COOKIE } from "@/lib/auth";

export async function POST(req: Request) {
  let password: unknown;
  try {
    ({ password } = await req.json());
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }

  if (!passwordOk(password)) {
    return Response.json({ error: "invalid password" }, { status: 401 });
  }

  const jar = await cookies();
  jar.set(SESSION_COOKIE, sessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    // Served over http on a private network (Tailscale); a Secure cookie would
    // be dropped. Front with TLS and set this true if you expose it differently.
    secure: false,
    maxAge: 60 * 60 * 24 * 30,
  });
  return Response.json({ ok: true });
}
