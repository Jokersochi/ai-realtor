import { requireSession } from '@/lib/auth/session';
import { DashboardNav } from '@/components/dashboard-nav';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-64 shrink-0 flex-col border-r bg-muted/30 p-4">
        <div className="mb-8 px-1 text-lg font-bold tracking-tight">AI-Риелтор</div>
        <DashboardNav />
        <div className="mt-auto border-t pt-4 text-xs text-muted-foreground">
          <div className="truncate font-medium text-foreground">{session.email}</div>
          <div className="mt-1 capitalize">{session.role}</div>
        </div>
      </aside>
      <main className="flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl p-6 md:p-8">{children}</div>
      </main>
    </div>
  );
}
