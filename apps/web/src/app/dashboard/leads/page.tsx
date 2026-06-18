import { Badge, Card, CardContent } from '@ai-realtor/ui';
import { prisma } from '@ai-realtor/db';
import {
  LEAD_STAGE_LABELS,
  PLATFORM_DISPLAY_NAMES,
  formatDateTimeRu,
  formatPhoneRu,
} from '@ai-realtor/shared';
import { requireSession } from '@/lib/auth/session';

export default async function LeadsPage() {
  const session = await requireSession();
  const leads = await prisma.lead.findMany({
    where: { agencyId: session.agencyId },
    include: { property: true },
    orderBy: { updatedAt: 'desc' },
    take: 200,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Лиды</h1>

      {leads.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Лиды появятся сразу после публикации объектов и первых сообщений покупателей.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left">
                <tr>
                  <th className="p-3">Контакт</th>
                  <th className="p-3">Объект</th>
                  <th className="p-3">Площадка</th>
                  <th className="p-3">Стадия</th>
                  <th className="p-3">Оценка</th>
                  <th className="p-3">Обновлён</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.id} className="border-b hover:bg-muted/20">
                    <td className="p-3">
                      <div className="font-medium">{l.contactName ?? '—'}</div>
                      {l.contactPhone && (
                        <div className="text-xs text-muted-foreground">{formatPhoneRu(l.contactPhone)}</div>
                      )}
                    </td>
                    <td className="line-clamp-1 p-3">{l.property.title}</td>
                    <td className="p-3">{PLATFORM_DISPLAY_NAMES[l.platform]}</td>
                    <td className="p-3">
                      <Badge variant={l.stage === 'closed_won' ? 'success' : 'secondary'}>
                        {LEAD_STAGE_LABELS[l.stage]}
                      </Badge>
                    </td>
                    <td className="p-3">{l.score}</td>
                    <td className="p-3 text-xs text-muted-foreground">{formatDateTimeRu(l.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
