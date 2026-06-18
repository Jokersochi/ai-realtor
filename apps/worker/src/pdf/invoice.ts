import PDFDocument from 'pdfkit';
import type { Agency, Property } from '@prisma/client';
import { formatDateRu, formatRub } from '@ai-realtor/shared';
import { FONT_BOLD, FONT_REGULAR } from './fonts.js';

export interface InvoiceInput {
  agency: Agency;
  property: Property;
  buyerName: string;
  amountKopecks: bigint;
}

export function generateInvoicePdf(input: InvoiceInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('Regular', FONT_REGULAR);
    doc.registerFont('Bold', FONT_BOLD);
    doc.font('Bold').fontSize(16).text('Счёт на оплату аванса', { align: 'center' });
    doc.moveDown();

    doc.font('Regular').fontSize(11);
    doc.text(`Дата: ${formatDateRu(new Date())}`);
    doc.text(`Плательщик: ${input.buyerName}`);
    doc.text(`Получатель: ${input.agency.name}${input.agency.inn ? `, ИНН ${input.agency.inn}` : ''}`);
    doc.moveDown();

    doc.font('Bold').text('Назначение платежа:');
    doc.font('Regular').text(
      `Аванс за объект недвижимости: ${input.property.title} (${(input.property.address as { fullText?: string }).fullText ?? ''}).`,
    );
    doc.moveDown();

    doc.font('Bold').text(`Сумма: ${formatRub(Number(input.amountKopecks))}`);
    doc.moveDown(3);

    doc
      .font('Regular')
      .fontSize(9)
      .fillColor('#555')
      .text(
        'Реквизиты для перевода предоставляются отдельным сообщением от риелтора. Перед оплатой сверьте реквизиты.',
      );

    doc.end();
  });
}
