import { Worker, type Job } from 'bullmq';
import { prisma } from '@ai-realtor/db';
import { QUEUE_NAMES } from '@ai-realtor/shared';
import { decryptCredentials, getAdapter } from '@ai-realtor/adapters';
import { getRedis } from '../redis.js';
import { queues, type LeadFetchJobData } from '../queues.js';

/**
 * Polling-задача: раз в N минут тянем новые сообщения с площадки, создаём лиды/сообщения,
 * и ставим в очередь dialog для автоответа.
 */
export function startLeadsWorker() {
  return new Worker<LeadFetchJobData>(
    QUEUE_NAMES.leads,
    async (job: Job<LeadFetchJobData>) => {
      const { agencyId, platform, credentialId } = job.data;

      const credRow = await prisma.platformCredential.findUnique({ where: { id: credentialId } });
      if (!credRow || !credRow.isActive) return;
      const creds = decryptCredentials(credRow.encryptedPayload, credRow.nonce);
      const adapter = getAdapter(platform);

      // Тянем последний час.
      const since = new Date(Date.now() - 60 * 60 * 1000);
      const messages = await adapter.fetchMessages({
        credentials: creds,
        since,
        proxyUrl: process.env.PROXY_URL,
      });

      for (const m of messages) {
        // Ищем listing по платформе/threadId → property
        const convo = await prisma.conversation.findFirst({
          where: { platform, externalThreadId: m.externalThreadId },
        });

        let conversationId = convo?.id;
        let leadId: string | undefined = undefined;

        if (!convo) {
          // Новый лид + conversation. Нужна привязка к property — через listing нет прямой.
          // В Phase 0 упрощаем: ищем первый активный listing этого агентства на платформе.
          const listing = await prisma.listing.findFirst({
            where: { platform, status: 'active', property: { agencyId } },
            include: { property: true },
            orderBy: { publishedAt: 'desc' },
          });
          if (!listing) {
            console.warn(`[leads] нет активных listing для ${platform}, пропускаем сообщение`);
            continue;
          }
          const lead = await prisma.lead.upsert({
            where: {
              platform_externalContactId_propertyId: {
                platform,
                externalContactId: m.externalContactId,
                propertyId: listing.propertyId,
              },
            },
            create: {
              agencyId,
              propertyId: listing.propertyId,
              listingId: listing.id,
              platform,
              stage: 'new',
              contactName: m.contactName,
              contactPhone: m.contactPhone,
              externalContactId: m.externalContactId,
            },
            update: { contactName: m.contactName ?? undefined },
          });
          leadId = lead.id;

          const newConvo = await prisma.conversation.create({
            data: {
              leadId: lead.id,
              platform,
              externalThreadId: m.externalThreadId,
              lastActivityAt: m.receivedAt,
            },
          });
          conversationId = newConvo.id;
        } else {
          leadId = (await prisma.lead.findUnique({ where: { id: convo.leadId } }))?.id;
        }

        if (!conversationId || !leadId) continue;

        // Проверяем дубль
        const exists = await prisma.message.findFirst({
          where: { conversationId, content: m.text, createdAt: { gte: new Date(m.receivedAt.getTime() - 30_000) } },
        });
        if (exists) continue;

        const msg = await prisma.message.create({
          data: {
            conversationId,
            role: 'user',
            content: m.text,
            createdAt: m.receivedAt,
          },
        });

        await queues.dialog.add('reply', {
          leadId,
          conversationId,
          incomingMessageId: msg.id,
        });
      }
    },
    { connection: getRedis(), concurrency: 1 },
  );
}
