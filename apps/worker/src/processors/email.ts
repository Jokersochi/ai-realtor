import { Worker, type Job } from 'bullmq';
import { Resend } from 'resend';
import { QUEUE_NAMES } from '@ai-realtor/shared';
import { getRedis } from '../redis.js';
import type { EmailJobData } from '../queues.js';

let resend: Resend | null = null;
function getResend(): Resend {
  if (!resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error('RESEND_API_KEY не задан');
    resend = new Resend(key);
  }
  return resend;
}

export function startEmailWorker() {
  return new Worker<EmailJobData>(
    QUEUE_NAMES.email,
    async (job: Job<EmailJobData>) => {
      const { to, subject, html } = job.data;
      const from = process.env.EMAIL_FROM ?? 'noreply@ai-realtor.ru';
      const { error } = await getResend().emails.send({ from, to, subject, html });
      if (error) throw new Error(`Resend failed: ${error.message}`);
    },
    { connection: getRedis(), concurrency: 10 },
  );
}
