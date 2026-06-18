import { NextResponse } from 'next/server';
import { prisma } from '@ai-realtor/db';
import { yukassaWebhookSchema } from '@ai-realtor/shared';
import { verifyYukassaIpAllowlist } from '@/lib/yukassa/verify';

export const runtime = 'nodejs';

/**
 * ЮKassa webhook. Документация: https://yookassa.ru/developers/using-api/webhooks
 * Безопасность: IP allowlist (ЮKassa публикует диапазоны). Payload приходит JSON.
 */
export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
  if (!verifyYukassaIpAllowlist(ip)) {
    console.warn('[yukassa] reject webhook from non-allowed ip:', ip);
    return NextResponse.json({ ok: false }, { status: 403 });
  }

  const raw = (await request.json()) as unknown;
  const parsed = yukassaWebhookSchema.safeParse(raw);
  if (!parsed.success) {
    console.error('[yukassa] invalid payload:', parsed.error.issues);
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const { event, object } = parsed.data;
  const paymentId = object.id;
  const subscriptionId = object.metadata?.subscriptionId;

  if (!subscriptionId) {
    console.warn('[yukassa] payment has no subscriptionId metadata:', paymentId);
    return NextResponse.json({ ok: true });
  }

  await prisma.payment.upsert({
    where: { yukassaPaymentId: paymentId },
    update: {
      status: object.status,
      paidAt: object.paid ? new Date() : null,
      rawWebhook: raw as never,
    },
    create: {
      subscriptionId,
      yukassaPaymentId: paymentId,
      amountKopecks: BigInt(Math.round(parseFloat(object.amount.value) * 100)),
      currency: object.amount.currency,
      status: object.status,
      paidAt: object.paid ? new Date() : null,
      rawWebhook: raw as never,
    },
  });

  if (event === 'payment.succeeded') {
    const sub = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (sub) {
      const nextPeriodEnd = new Date(sub.currentPeriodEnd);
      nextPeriodEnd.setMonth(nextPeriodEnd.getMonth() + 1);
      await prisma.subscription.update({
        where: { id: subscriptionId },
        data: {
          status: 'active',
          currentPeriodStart: sub.currentPeriodEnd,
          currentPeriodEnd: nextPeriodEnd,
          yukassaPaymentMethodId: object.payment_method?.saved
            ? object.payment_method.id
            : sub.yukassaPaymentMethodId,
          tokensUsedThisPeriod: 0n,
        },
      });
    }
  } else if (event === 'payment.canceled') {
    await prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: 'past_due' },
    });
  }

  return NextResponse.json({ ok: true });
}
