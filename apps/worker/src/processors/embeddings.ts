import { Worker, type Job } from 'bullmq';
import { QUEUE_NAMES } from '@ai-realtor/shared';
import { indexPropertyContent } from '@ai-realtor/ai/rag';
import { getRedis } from '../redis.js';
import type { EmbeddingsJobData } from '../queues.js';

export function startEmbeddingsWorker() {
  return new Worker<EmbeddingsJobData>(
    QUEUE_NAMES.embeddings,
    async (job: Job<EmbeddingsJobData>) => {
      const { propertyId, chunkType, content, metadata } = job.data;
      await indexPropertyContent(propertyId, content, chunkType, metadata ?? {});
    },
    { connection: getRedis(), concurrency: 3 },
  );
}
