import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Dashboard } from "@/components/Dashboard";
import { authEnabled, isValidSession, SESSION_COOKIE } from "@/lib/auth";

// Always render per-request so the auth guard runs with the runtime env, even
// if the panel password was unset at build time.
export const dynamic = "force-dynamic";

export default async function Home() {
  if (authEnabled()) {
    const jar = await cookies();
    if (!isValidSession(jar.get(SESSION_COOKIE)?.value)) redirect("/login");
  }
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      <Dashboard />
    </main>
  );
}
