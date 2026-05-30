"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/supabase-browser";

export function LoginForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setError(null);
    setMessage(null);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    const supabase = browserClient();

    const result = mode === "password"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${nextPath}` },
      });

    setIsLoading(false);

    if (result.error) {
      setError(result.error.message);
      return;
    }

    if (mode === "magic") {
      setMessage("Magic link отправлен на email.");
      return;
    }

    router.push(nextPath);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      {error ? <div className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</div> : null}
      {message ? <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{message}</div> : null}

      <div className="grid grid-cols-2 rounded-lg border border-black/10 p-1 text-sm">
        <button type="button" className={`rounded-md px-3 py-2 ${mode === "password" ? "bg-ink text-white" : ""}`} onClick={() => setMode("password")}>
          Пароль
        </button>
        <button type="button" className={`rounded-md px-3 py-2 ${mode === "magic" ? "bg-ink text-white" : ""}`} onClick={() => setMode("magic")}>
          Magic link
        </button>
      </div>

      <label className="block space-y-2">
        <span className="label">Email</span>
        <input className="input" name="email" type="email" required />
      </label>

      {mode === "password" ? (
        <label className="block space-y-2">
          <span className="label">Пароль</span>
          <input className="input" name="password" type="password" required />
        </label>
      ) : null}

      <button className="btn-primary w-full" disabled={isLoading}>
        {isLoading ? "Проверка..." : "Войти"}
      </button>
    </form>
  );
}
