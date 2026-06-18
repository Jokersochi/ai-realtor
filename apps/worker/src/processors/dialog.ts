import { Worker, type Job } from 'bullmq';
import { prisma } from '@ai-realtor/db';
import { QUEUE_NAMES, PLATFORM_DISPLAY_NAMES, formatRub, formatArea, formatRoomsShort, LEAD_STAGE_LABELS } from '@ai-realtor/shared';
import { runSalesAgent, type ToolName } from '@ai-realtor/ai';
import { searchPropertyKnowledge } from '@ai-realtor/ai/rag';
import { decryptCredentials, getAdapter } from '@ai-realtor/adapters';
import { getRedis } from '../redis.js';
import type { DialogJobData } from '../queues.js';

/**
 * Обработка входящего сообщения: сформировать ответ через Claude agent loop
 * (с RAG и инструментами), отправить ответ в мессенджер площадки, сохранить в БД.
 */
export function startDialogWorker() {
  return new Worker<DialogJobData>(
    QUEUE_NAMES.dialog,
    async (job: Job<DialogJobData>) => {
      const { leadId, conversationId, incomingMessageId } = job.data;

      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        include: { property: true, agency: true },
      });
      if (!lead) throw new Error(`Lead ${leadId} не найден`);
      if (lead.aiPausedByUser) {
        console.info(`[dialog] lead ${leadId} paused by user, пропускаем`);
        return;
      }

      const incoming = await prisma.message.findUnique({ where: { id: incomingMessageId } });
      if (!incoming) throw new Error(`Message ${incomingMessageId} не найден`);

      const history = await prisma.message.findMany({
        where: { conversationId, id: { not: incomingMessageId } },
        orderBy: { createdAt: 'asc' },
        take: 40,
      });

      const attr = lead.property.attributes as { totalArea?: number; rooms?: number; floor?: number; totalFloors?: number; buildYear?: number };
      const addr = lead.property.address as { fullText: string };
      const priceRub = formatRub(Number(lead.property.priceKopecks));

      const ragChunks = await searchPropertyKnowledge(lead.propertyId, incoming.content, 5);
      const faqContext = ragChunks.map((c, i) => `[${i + 1}] ${c.content}`).join('\n\n') || '(база знаний пуста)';

      const result = await runSalesAgent({
        systemContext: {
          agencyName: lead.agency.name,
          realtorName: 'риелтор',
          propertyTitle: lead.property.title,
          priceRub,
          address: addr.fullText,
          area: formatArea(attr.totalArea ?? 0),
          rooms: formatRoomsShort(attr.rooms),
          floor: attr.floor && attr.totalFloors ? `${attr.floor}/${attr.totalFloors}` : '—',
          buildYear: attr.buildYear ? String(attr.buildYear) : '—',
          mainFeatures: lead.property.description.slice(0, 200),
          faqContext,
        },
        history: history.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
        userMessage: incoming.content,
        toolContext: {
          agencyId: lead.agencyId,
          leadId: lead.id,
          propertyId: lead.propertyId,
          conversationId,
        },
        toolExecutor: toolExecutor,
      });

      // Сохраняем ответ AI
      const assistantMsg = await prisma.message.create({
        data: {
          conversationId,
          role: 'assistant',
          content: result.finalText,
          tokensIn: result.totalUsage.inputTokens,
          tokensOut: result.totalUsage.outputTokens,
          costUsdMicros: estimateCostMicros(result.totalUsage),
          toolCalls: result.toolCalls as never,
        },
      });

      // Отправляем в мессенджер платформы
      const credRow = await prisma.platformCredential.findFirst({
        where: { agencyId: lead.agencyId, platform: lead.platform, isActive: true },
      });
      if (!credRow) throw new Error(`Нет активных creds для ${lead.platform}`);
      const creds = decryptCredentials(credRow.encryptedPayload, credRow.nonce);

      const convo = await prisma.conversation.findUnique({ where: { id: conversationId } });
      if (!convo?.externalThreadId) {
        console.warn(`[dialog] conversation ${conversationId} has no externalThreadId`);
        return;
      }

      const adapter = getAdapter(lead.platform);
      const sendResult = await adapter.sendMessage({
        externalThreadId: convo.externalThreadId,
        text: result.finalText,
        credentials: creds,
        proxyUrl: process.env.PROXY_URL,
      });

      if (!sendResult.ok) {
        console.error(`[dialog] failed to send: ${sendResult.error}`);
        await prisma.message.update({ where: { id: assistantMsg.id }, data: { content: `${result.finalText}\n\n[не отправлено: ${sendResult.error}]` } });
        throw new Error(sendResult.error ?? 'send failed');
      }

      // Учёт токенов
      await prisma.subscription.updateMany({
        where: { agencyId: lead.agencyId, status: { in: ['active', 'trialing'] } },
        data: {
          tokensUsedThisPeriod: { increment: BigInt(result.totalUsage.inputTokens + result.totalUsage.outputTokens) },
        },
      });
    },
    { connection: getRedis(), concurrency: Number(process.env.WORKER_CONCURRENCY ?? 4) },
  );
}

function estimateCostMicros(u: { inputTokens: number; outputTokens: number; cacheReadTokens: number }): number {
  // Claude Opus 4.5: $15/1M input, $75/1M output, $1.50/1M cache-read.
  const inputCost = (u.inputTokens - u.cacheReadTokens) * 15;
  const cacheCost = u.cacheReadTokens * 1.5;
  const outputCost = u.outputTokens * 75;
  // итого в долларо-микро (1e-6 USD)
  return Math.round(inputCost + cacheCost + outputCost);
}

async function toolExecutor(
  name: ToolName,
  input: unknown,
  ctx: { agencyId: string; leadId: string; propertyId: string; conversationId: string },
) {
  try {
    switch (name) {
      case 'update_lead_info': {
        const args = input as {
          budget_rub?: number;
          stage?: Parameters<typeof prisma.lead.update>[0]['data']['stage'];
          notes?: string;
        };
        await prisma.lead.update({
          where: { id: ctx.leadId },
          data: {
            budgetKopecks: args.budget_rub != null ? BigInt(args.budget_rub * 100) : undefined,
            stage: args.stage,
            notes: args.notes,
          },
        });
        return { ok: true };
      }
      case 'schedule_viewing': {
        const args = input as { date: string; confirmed_from_user: boolean; notes?: string };
        if (!args.confirmed_from_user) return { ok: false, error: 'user not confirmed' };
        await prisma.lead.update({
          where: { id: ctx.leadId },
          data: { stage: 'viewing_scheduled', notes: `Просмотр: ${args.date}. ${args.notes ?? ''}` },
        });
        return { ok: true, data: { scheduled_for: args.date } };
      }
      case 'request_realtor_callback': {
        const args = input as { phone?: string; when: string; topic: string };
        if (args.phone) {
          await prisma.lead.update({
            where: { id: ctx.leadId },
            data: { contactPhone: args.phone, notes: `Перезвонить (${args.when}): ${args.topic}` },
          });
        }
        return { ok: true };
      }
      case 'escalate_to_human': {
        const args = input as { reason: string; summary: string };
        await prisma.lead.update({
          where: { id: ctx.leadId },
          data: { aiPausedByUser: true, notes: `[AI escalation: ${args.reason}] ${args.summary}` },
        });
        return { ok: true, data: { message: 'Риелтор уведомлён' } };
      }
      case 'search_knowledge_base': {
        const args = input as { query: string; top_k?: number };
        const chunks = await searchPropertyKnowledge(ctx.propertyId, args.query, args.top_k ?? 5);
        return { ok: true, data: chunks.slice(0, 5) };
      }
    }
    return { ok: false, error: `unknown tool: ${name as string}` };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
