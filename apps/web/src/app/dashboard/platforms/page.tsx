import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ai-realtor/ui';
import { PLATFORM_DISPLAY_NAMES, LISTING_PLATFORMS } from '@ai-realtor/shared';
import { prisma } from '@ai-realtor/db';
import { requireSession } from '@/lib/auth/session';

export default async function PlatformsPage() {
  const session = await requireSession();
  const creds = await prisma.platformCredential.findMany({
    where: { agencyId: session.agencyId, isActive: true },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Площадки</h1>
      <p className="text-muted-foreground">
        Подключите аккаунты к площадкам. Логины/пароли хранятся в зашифрованном хранилище и доступны только серверу.
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        {LISTING_PLATFORMS.map((platform) => {
          const connected = creds.some((c) => c.platform === platform);
          return (
            <Card key={platform}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  {PLATFORM_DISPLAY_NAMES[platform]}
                  <Badge variant={connected ? 'success' : 'outline'}>
                    {connected ? 'Подключено' : 'Не подключено'}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  {platform === 'avito' ? 'Готово к публикации (Phase 0)' : 'Доступно в Phase 1'}
                </CardDescription>
              </CardHeader>
              <CardContent />
            </Card>
          );
        })}
      </div>
    </div>
  );
}
