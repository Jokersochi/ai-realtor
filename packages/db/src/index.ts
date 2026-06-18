import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export * from '@prisma/client';

/**
 * Выполнить callback в контексте tenant'а: SET LOCAL app.current_agency_id=<agencyId>.
 * Это активирует RLS-политики из миграций.
 */
export async function withTenant<T>(
  agencyId: string,
  fn: (tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL app.current_agency_id = '${agencyId.replace(/'/g, "''")}'`);
    return fn(tx as unknown as Parameters<typeof fn>[0]);
  });
}
