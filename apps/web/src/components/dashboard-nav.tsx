'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@ai-realtor/ui';

const NAV = [
  { href: '/dashboard', label: 'Главная' },
  { href: '/dashboard/properties', label: 'Объекты' },
  { href: '/dashboard/leads', label: 'Лиды' },
  { href: '/dashboard/conversations', label: 'Диалоги' },
  { href: '/dashboard/documents', label: 'Документы' },
  { href: '/dashboard/platforms', label: 'Площадки' },
  { href: '/dashboard/billing', label: 'Подписка' },
  { href: '/dashboard/settings', label: 'Настройки' },
] as const;

function isNavActive(pathname: string, href: string) {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function DashboardNav() {
  const pathname = usePathname();

  return (
    <nav className="space-y-0.5">
      {NAV.map((item) => {
        const active = isNavActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'block rounded-md px-3 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
