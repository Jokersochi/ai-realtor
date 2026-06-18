import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ai-realtor/ui';
import { prisma, withTenant } from '@ai-realtor/db';
import { formatRub, LEAD_STAGE_LABELS } from '@ai-realtor/shared';
import { requireSession } from '@/lib/auth/session';

export default async function DashboardHome() {
  const session = await requireSession();

  const [propertyCount, activeLeads, closedDeals, totalRevenueKopecks] = await withTenant(
    session.agencyId,
    async (tx) => {
      const propertyCount = await tx.property.count({ where: { agencyId: session.agencyId } });
      const activeLeads = await tx.lead.count({
        where: {
          agencyId: session.agencyId,
          stage: { in: ['new', 'qualifying', 'viewing_scheduled', 'negotiating', 'deposit_paid'] },
        },
      });
      const closedDeals = await tx.lead.count({
        where: { agencyId: session.agencyId, stage: 'closed_won' },
      });
      const sum = await tx.property.aggregate({
        where: {
          agencyId: session.agencyId,
          leads: { some: { stage: 'closed_won' } },
        },
        _sum: { priceKopecks: true },
      });
      return [propertyCount, activeLeads, closedDeals, sum._sum.priceKopecks ?? 0n] as const;
    },
  );

  const byStage = await prisma.lead.groupBy({
    by: ['stage'],
    where: { agencyId: session.agencyId },
    _count: true,
  });

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold">Дашборд</h1>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Объектов" value={String(propertyCount)} />
        <StatCard title="Активных лидов" value={String(activeLeads)} />
        <StatCard title="Сделок закрыто" value={String(closedDeals)} />
        <StatCard title="Оборот" value={formatRub(Number(totalRevenueKopecks))} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Воронка</CardTitle>
          <CardDescription>Лиды по стадиям</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {byStage.map((s) => (
              <div key={s.stage} className="flex justify-between border-b py-2">
                <span>{LEAD_STAGE_LABELS[s.stage]}</span>
                <span className="font-semibold">{s._count}</span>
              </div>
            ))}
            {byStage.length === 0 && (
              <p className="text-sm text-muted-foreground">Пока нет лидов. Опубликуйте первый объект.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ title, value }: { title: string; value: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{title}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-bold">{value}</div>
      </CardContent>
    </Card>
  );
}
