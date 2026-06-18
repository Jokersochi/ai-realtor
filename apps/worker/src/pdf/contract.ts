import PDFDocument from 'pdfkit';
import type { Agency, Property } from '@prisma/client';
import { formatDateRu, formatRub } from '@ai-realtor/shared';
import { FONT_BOLD, FONT_REGULAR } from './fonts.js';

export interface ContractInput {
  agency: Agency;
  property: Property;
  buyerName: string;
  type: 'preliminary_contract' | 'purchase_agreement' | 'act_of_acceptance';
}

/**
 * Шаблон предварительного договора купли-продажи. Для реальных сделок юрист
 * должен утвердить шаблон; в Phase 0 используется как черновик для ускорения
 * работы риелтора.
 */
export function generateContractPdf(input: ContractInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('Regular', FONT_REGULAR);
    doc.registerFont('Bold', FONT_BOLD);
    doc.font('Regular').fontSize(10);

    const addr = input.property.address as { fullText?: string };
    const title =
      input.type === 'preliminary_contract'
        ? 'Предварительный договор купли-продажи недвижимости'
        : input.type === 'purchase_agreement'
          ? 'Договор купли-продажи недвижимости'
          : 'Акт приёма-передачи';

    doc.font('Bold').fontSize(14).text(title, { align: 'center' });
    doc.moveDown(0.5);
    doc
      .font('Regular')
      .fontSize(10)
      .text(`г. ${(addr.fullText ?? '').split(',')[0] ?? 'Москва'}`, { continued: true })
      .text(`          ${formatDateRu(new Date())}`, { align: 'right' });
    doc.moveDown(1);

    doc.text(
      `Агентство недвижимости «${input.agency.name}»${
        input.agency.inn ? ` (ИНН ${input.agency.inn})` : ''
      }, действующее от имени Продавца, и гражданин(ка) Российской Федерации ${input.buyerName} (далее — «Покупатель»), заключили настоящий договор о нижеследующем:`,
    );
    doc.moveDown();

    doc.font('Bold').text('1. Предмет договора');
    doc.font('Regular').text(
      `1.1. Продавец обязуется передать в собственность Покупателя объект недвижимости: ${input.property.title}, расположенный по адресу: ${addr.fullText ?? '—'}.`,
    );
    doc.moveDown(0.3);

    doc.font('Bold').text('2. Цена и порядок расчётов');
    doc
      .font('Regular')
      .text(
        `2.1. Цена объекта составляет ${formatRub(Number(input.property.priceKopecks))}. Оплата производится в безналичной форме на расчётный счёт Продавца.`,
      );
    doc.moveDown(0.3);

    doc.font('Bold').text('3. Срок заключения основного договора');
    doc
      .font('Regular')
      .text(
        '3.1. Стороны обязуются заключить основной договор купли-продажи не позднее 30 (тридцати) календарных дней с даты подписания настоящего предварительного договора.',
      );
    doc.moveDown(0.3);

    doc.font('Bold').text('4. Ответственность сторон');
    doc
      .font('Regular')
      .text(
        '4.1. Ответственность сторон за неисполнение обязательств регулируется действующим законодательством РФ.',
      );
    doc.moveDown(2);

    // Подписи
    const y = doc.y;
    doc.text('Продавец:', 50, y).text(`____________________ / ${input.agency.name} /`, 50, y + 15);
    doc.text('Покупатель:', 320, y).text(`____________________ / ${input.buyerName} /`, 320, y + 15);

    doc.moveDown(6);
    doc.fontSize(8).fillColor('#888').text(
      'Документ сгенерирован платформой AI-Риелтор. Не является офертой. Требует юридической проверки.',
      { align: 'center' },
    );

    doc.end();
  });
}
