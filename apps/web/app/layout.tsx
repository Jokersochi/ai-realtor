import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: { template: "AI Realtor · %s", default: "AI Realtor" },
  description: "MVP для обработки лидов и записи на показы",
  openGraph: {
    title: "AI Realtor",
    description: "MVP для обработки лидов и записи на показы",
    locale: "ru_RU",
    siteName: "AI Realtor",
  },
};

const NAV_ITEMS = [
  ["/dashboard", "Dashboard"],
  ["/properties", "Объекты"],
  ["/agents", "ИИ-агенты"],
  ["/leads", "Лиды"],
  ["/conversations", "Переговоры"],
  ["/viewings", "Показы"],
  ["/settings", "Настройки"],
] as const;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <div className="min-h-screen lg:flex">
          <aside className="border-b border-black/10 bg-white/80 p-4 lg:min-h-screen lg:w-64 lg:border-b-0 lg:border-r lg:p-6">
            <div className="mb-4 lg:mb-8">
              <div className="text-lg font-semibold tracking-tight">AI Realtor</div>
              <div className="text-xs text-muted">Денежная v1 · 1 объект</div>
            </div>
            <nav className="flex gap-2 overflow-x-auto lg:block lg:space-y-1">
              {NAV_ITEMS.map(([href, label]) => (
                <Link
                  key={href}
                  href={href}
                  className="block whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-black/5"
                >
                  {label}
                </Link>
              ))}
            </nav>
          </aside>
          <main className="w-full flex-1 p-4 sm:p-6 lg:p-10">{children}</main>
        </div>
      </body>
    </html>
  );
}
