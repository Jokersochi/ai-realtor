import { LoginForm } from "@/components/LoginForm";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Вход" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const nextPath = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <div className="mb-8">
        <div className="text-sm font-medium text-muted">AI Realtor</div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Вход владельца</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Доступ к лидам, показам и настройкам защищён Supabase Auth.
        </p>
      </div>
      <LoginForm nextPath={nextPath} />
    </main>
  );
}
