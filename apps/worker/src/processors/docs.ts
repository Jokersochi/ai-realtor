import { Worker, type Job } from 'bullmq';
import { prisma } from '@ai-realtor/db';
import { DOCUMENT_TYPE_LABELS, QUEUE_NAMES } from '@ai-realtor/shared';
import { getRedis } from '../redis.js';
import type { DocsJobData } from '../queues.js';
import { generateContractPdf } from '../pdf/contract.js';
import { generateInvoicePdf } from '../pdf/invoice.js';
import { uploadPdf } from '../storage.js';

export function startDocsWorker() {
  return new Worker<DocsJobData>(
    QUEUE_NAMES.docs,
    async (job: Job<DocsJobData>) => {
      const { agencyId, leadId, type } = job.data;

      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        include: { property: true, agency: true },
      });
      if (!lead) throw new Error(`Lead ${leadId} не найден`);

      let pdfBuffer: Buffer;
      if (type === 'deposit_invoice') {
        pdfBuffer = await generateInvoicePdf({
          agency: lead.agency,
          property: lead.property,
          buyerName: lead.contactName ?? 'Покупатель',
          amountKopecks: BigInt(Math.round(Number(lead.property.priceKopecks) * 0.05)),
        });
      } else {
        pdfBuffer = await generateContractPdf({
          agency: lead.agency,
          property: lead.property,
          buyerName: lead.contactName ?? 'Покупатель',
          type,
        });
      }

      const path = `documents/${agencyId}/${leadId}/${type}-${Date.now()}.pdf`;
      const url = await uploadPdf(path, pdfBuffer);

      await prisma.document.create({
        data: {
          agencyId,
          leadId,
          propertyId: lead.propertyId,
          type,
          title: `${DOCUMENT_TYPE_LABELS[type]} — ${lead.property.title}`,
          pdfUrl: url,
          data: {
            buyer: lead.contactName ?? '',
            propertySnapshot: {
              title: lead.property.title,
              price: Number(lead.property.priceKopecks),
            },
          },
        },
      });
    },
    { connection: getRedis(), concurrency: 2 },
  );
}
