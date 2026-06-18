import { randomUUID } from 'node:crypto';
import { SUBSCRIPTION_PLAN_DETAILS, type SubscriptionPlan } from '@ai-realtor/shared';

/**
 * Минимальный клиент ЮKassa для создания рекуррентных платежей.
 * Полный цикл:
 *  1) Первый платёж: save_payment_method=true → получаем payment_method_id.
 *  2) Последующие: создаём payment с payment_method_id → auto-capture.
 * Webhook /api/webhooks/yukassa обновляет статус подписки.
 */

const API_URL = 'https://api.yookassa.ru/v3';

function getAuthHeader(): string {
  const shopId = process.env.YUKASSA_SHOP_ID;
  const secret = process.env.YUKASSA_SECRET_KEY;
  if (!shopId || !secret) throw new Error('YUKASSA credentials не заданы');
  return 'Basic ' + Buffer.from(`${shopId}:${secret}`).toString('base64');
}

export interface CreatePaymentInput {
  plan: SubscriptionPlan;
  subscriptionId: string;
  agencyId: string;
  returnUrl: string;
  savePaymentMethod?: boolean;
  paymentMethodId?: string;
  description?: string;
}

export interface YukassaPaymentResponse {
  id: string;
  status: string;
  confirmation?: { type: string; confirmation_url?: string };
  amount: { value: string; currency: string };
}

export async function createPayment(input: CreatePaymentInput): Promise<YukassaPaymentResponse> {
  const plan = SUBSCRIPTION_PLAN_DETAILS[input.plan];
  const idempotencyKey = randomUUID();

  const body: Record<string, unknown> = {
    amount: { value: plan.priceRub.toFixed(2), currency: 'RUB' },
    description:
      input.description ?? `AI-Риелтор, тариф «${plan.name}» для агентства ${input.agencyId.slice(0, 8)}`,
    capture: true,
    metadata: { subscriptionId: input.subscriptionId, agencyId: input.agencyId, plan: input.plan },
  };

  if (input.paymentMethodId) {
    body.payment_method_id = input.paymentMethodId;
  } else {
    body.confirmation = { type: 'redirect', return_url: input.returnUrl };
    body.save_payment_method = input.savePaymentMethod ?? true;
  }

  const res = await fetch(`${API_URL}/payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotence-Key': idempotencyKey,
      Authorization: getAuthHeader(),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`YuKassa createPayment failed (${res.status}): ${text}`);
  }
  return (await res.json()) as YukassaPaymentResponse;
}
