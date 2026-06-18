import { redirect } from 'next/navigation';
import { prisma } from '@ai-realtor/db';
import { getCurrentUser } from '../supabase/server.js';

export interface SessionContext {
  userId: string;
  email: string;
  agencyId: string;
  role: 'owner' | 'admin' | 'agent' | 'assistant';
}

/**
 * Загружает текущую сессию: user + primary membership.
 * Если пользователь не залогинен или не привязан к агентству — редиректит.
 */
export async function requireSession(): Promise<SessionContext> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const membership = await prisma.membership.findFirst({
    where: { userId: user.id, isActive: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!membership) redirect('/onboarding');

  return {
    userId: user.id,
    email: user.email ?? '',
    agencyId: membership.agencyId,
    role: membership.role,
  };
}
