import { Badge, Card, CardContent, CardHeader, CardTitle } from '@ai-realtor/ui';
import { prisma } from '@ai-realtor/db';
import { SUBSCRIPTION_PLAN_DETAILS, formatDateRu, formatRub } from '@ai-realtor/shared';
import { requireSession } from '@/lib/auth/session';

export default async function BillingPage() {
  const session = await requireSession();
  const sub = await prisma.subscription.findFirst({
    where: { agencyId: session.agencyId },
    orderBy: { createdAt: 'desc' },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Подписка</h1>

      {!sub ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Подписка не найдена. Свяжитесь с поддержкой.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              Тариф «{SUBSCRIPTION_PLAN_DETAILS[sub.plan].name}»
              <Badge variant={sub.status === 'active' ? 'success' : 'warning'}>{sub.status}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>Цена: {formatRub(SUBSCRIPTION_PLAN_DETAILS[sub.plan].priceRub * 100)} / мес</div>
            <div>Период: с {formatDateRu(sub.currentPeriodStart)} по {formatDateRu(sub.currentPeriodEnd)}</div>
            <div>
              Использовано AI-токенов: {sub.tokensUsedThisPeriod.toString()} /{' '}
              {SUBSCRIPTION_PLAN_DETAILS[sub.plan].aiTokensLimit.toLocaleString('ru-RU')}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
