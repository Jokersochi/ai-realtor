import './globals.css';
import type { Metadata } from 'next';
import { Toaster } from 'sonner';

export const metadata: Metadata = {
  title: 'AI-Риелтор — автоматизация продаж недвижимости',
  description:
    'Multi-tenant SaaS для агентств недвижимости в РФ. AI-диалоги на Авито/ЦИАН/ДомКлик, автоматизация воронки, генерация документов.',
  other: { 'format-detection': 'telephone=no' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans antialiased">
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
