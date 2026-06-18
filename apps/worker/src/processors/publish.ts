import { Worker, type Job } from 'bullmq';
import { prisma } from '@ai-realtor/db';
import { QUEUE_NAMES, type Property } from '@ai-realtor/shared';
import { decryptCredentials, getAdapter } from '@ai-realtor/adapters';
import { getRedis } from '../redis.js';
import type { PublishJobData } from '../queues.js';

export function startPublishWorker() {
  return new Worker<PublishJobData>(
    QUEUE_NAMES.publish,
    async (job: Job<PublishJobData>) => {
      const { propertyId, platform, credentialId } = job.data;

      const property = await prisma.property.findUnique({ where: { id: propertyId } });
      if (!property) throw new Error(`Property ${propertyId} не найден`);

      const credRow = await prisma.platformCredential.findUnique({ where: { id: credentialId } });
      if (!credRow) throw new Error(`Credential ${credentialId} не найден`);
      const creds = decryptCredentials(credRow.encryptedPayload, credRow.nonce);

      const listing = await prisma.listing.upsert({
        where: { propertyId_platform: { propertyId, platform } },
        create: { propertyId, platform, status: 'publishing' },
        update: { status: 'publishing', errorMessage: null },
      });

      const adapter = getAdapter(platform);
      const domainProperty: Property = {
        agencyId: property.agencyId,
        type: property.type,
        title: property.title,
        description: property.description,
        priceKopecks: Number(property.priceKopecks),
        currency: 'RUB',
        address: property.address as Property['address'],
        attributes: property.attributes as Property['attributes'],
        photos: property.photos as Property['photos'],
        isActive: property.isActive,
      };

      const result = await adapter.publish({
        property: domainProperty,
        credentials: creds,
        proxyUrl: process.env.PROXY_URL,
      });

      if (result.ok) {
        await prisma.listing.update({
          where: { id: listing.id },
          data: {
            status: 'active',
            externalId: result.externalId,
            externalUrl: result.externalUrl,
            publishedAt: result.publishedAt,
            lastSyncedAt: result.publishedAt,
          },
        });
      } else {
        await prisma.listing.update({
          where: { id: listing.id },
          data: {
            status: result.retryable ? 'queued' : 'rejected',
            errorMessage: result.error,
          },
        });
        throw new Error(`publish failed: ${result.error}`);
      }
    },
    { connection: getRedis(), concurrency: Number(process.env.WORKER_CONCURRENCY ?? 2) },
  );
}
