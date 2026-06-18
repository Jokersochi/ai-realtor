import Link from 'next/link';
import { Badge, Button, Card, CardContent } from '@ai-realtor/ui';
import { prisma } from '@ai-realtor/db';
import { formatArea, formatRoomsShort, formatRub, PLATFORM_DISPLAY_NAMES } from '@ai-realtor/shared';
import { requireSession } from '@/lib/auth/session';

export default async function PropertiesPage() {
  const session = await requireSession();
  const properties = await prisma.property.findMany({
    where: { agencyId: session.agencyId },
    include: { listings: true },
    orderBy: { createdAt: 'desc' },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">Объекты</h1>
        <Button asChild>
          <Link href="/dashboard/properties/new">+ Новый объект</Link>
        </Button>
      </div>

      {properties.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Ещё нет объектов. Создайте первый — мы автоматически опубликуем его на выбранных площадках.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {properties.map((p) => {
            const attr = p.attributes as { totalArea?: number; rooms?: number };
            return (
              <Link key={p.id} href={`/dashboard/properties/${p.id}`}>
                <Card className="h-full transition hover:shadow-md">
                  <CardContent className="p-4">
                    <div className="mb-2 flex gap-2">
                      {p.listings.map((l) => (
                        <Badge key={l.id} variant={l.status === 'active' ? 'success' : 'secondary'}>
                          {PLATFORM_DISPLAY_NAMES[l.platform]}
                        </Badge>
                      ))}
                    </div>
                    <h3 className="line-clamp-2 font-semibold">{p.title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {formatRoomsShort(attr.rooms)} · {formatArea(attr.totalArea ?? 0)}
                    </p>
                    <p className="mt-2 text-lg font-bold">{formatRub(Number(p.priceKopecks))}</p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
