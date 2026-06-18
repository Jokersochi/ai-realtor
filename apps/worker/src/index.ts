import { initTelemetry, captureError } from './telemetry.js';

initTelemetry();

import { prisma } from '@ai-realtor/db';
import { QUEUE_NAMES } from '@ai-realtor/shared';
import { startPublishWorker } from './processors/publish.js';
import { startDialogWorker } from './processors/dialog.js';
import { startLeadsWorker } from './processors/leads.js';
import { startDocsWorker } from './processors/docs.js';
import { startEmailWorker } from './processors/email.js';
import { startEmbeddingsWorker } from './processors/embeddings.js';
import { queues } from './queues.js';
import { getRedis } from './redis.js';

const LEAD_POLL_INTERVAL_MS = Number(process.env.LEAD_POLL_INTERVAL_MS ?? 5 * 60 * 1000);

async function scheduleLeadPolling(): Promise<void> {
  const activeCreds = await prisma.platformCredential.findMany({
    where: { isActive: true },
    select: { id: true, agencyId: true, platform: true },
  });

  for (const cred of activeCreds) {
    const jobId = `poll:${cred.platform}:${cred.id}`;
    await queues.leads.add(
      'poll',
      { agencyId: cred.agencyId, platform: cred.platform, credentialId: cred.id },
      {
        jobId,
        repeat: { every: LEAD_POLL_INTERVAL_MS },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 86400 },
      },
    );
  }

  console.log(`[worker] запланирован polling для ${activeCreds.length} платформ-аккаунтов`);
}

async function main(): Promise<void> {
  console.log(`[worker] старт, очереди: ${Object.values(QUEUE_NAMES).join(', ')}`);

  const workers = [
    startPublishWorker(),
    startDialogWorker(),
    startLeadsWorker(),
    startDocsWorker(),
    startEmailWorker(),
    startEmbeddingsWorker(),
  ];

  for (const w of workers) {
    w.on('failed', (job, err) => {
      captureError(err, { queue: w.name, jobId: job?.id, data: job?.data });
    });
    w.on('error', (err) => {
      captureError(err, { queue: w.name, kind: 'worker-error' });
    });
  }

  await scheduleLeadPolling();

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[worker] получен ${signal}, graceful shutdown…`);
    try {
      await Promise.all(workers.map((w) => w.close()));
      await Promise.all(Object.values(queues).map((q) => q.close()));
      await getRedis().quit();
      await prisma.$disconnect();
    } catch (err) {
      captureError(err, { kind: 'shutdown' });
    }
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    captureError(reason, { kind: 'unhandledRejection' });
  });
  process.on('uncaughtException', (err) => {
    captureError(err, { kind: 'uncaughtException' });
  });
}

main().catch((err) => {
  captureError(err, { kind: 'bootstrap' });
  process.exit(1);
});
