import { Queue, type JobsOptions } from 'bullmq';
import { QUEUE_NAMES } from '@ai-realtor/shared';
import { getRedis } from './redis.js';

const defaultJobOpts: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: { age: 7 * 86400, count: 5000 },
  removeOnFail: { age: 30 * 86400 },
};

function makeQueue<T>(name: string): Queue<T> {
  return new Queue<T>(name, { connection: getRedis(), defaultJobOptions: defaultJobOpts });
}

export interface PublishJobData {
  propertyId: string;
  agencyId: string;
  platform: 'avito' | 'cian' | 'domklik' | 'yandex_realty';
  credentialId: string;
}

export interface DialogJobData {
  leadId: string;
  conversationId: string;
  incomingMessageId: string;
}

export interface LeadFetchJobData {
  agencyId: string;
  platform: 'avito' | 'cian' | 'domklik' | 'yandex_realty';
  credentialId: string;
}

export interface DocsJobData {
  agencyId: string;
  leadId: string;
  type: 'preliminary_contract' | 'purchase_agreement' | 'deposit_invoice' | 'act_of_acceptance';
}

export interface EmailJobData {
  to: string;
  subject: string;
  html: string;
}

export interface EmbeddingsJobData {
  propertyId: string;
  chunkType: 'description' | 'faq' | 'manual';
  content: string;
  metadata?: Record<string, string | number | boolean>;
}

export const queues = {
  publish: makeQueue<PublishJobData>(QUEUE_NAMES.publish),
  dialog: makeQueue<DialogJobData>(QUEUE_NAMES.dialog),
  leads: makeQueue<LeadFetchJobData>(QUEUE_NAMES.leads),
  docs: makeQueue<DocsJobData>(QUEUE_NAMES.docs),
  email: makeQueue<EmailJobData>(QUEUE_NAMES.email),
  embeddings: makeQueue<EmbeddingsJobData>(QUEUE_NAMES.embeddings),
};
