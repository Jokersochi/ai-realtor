import PDFDocument from 'pdfkit';
import fs from 'fs';

export default async function autoDocsCycle(leadData, propertyData, advance){
  // Договор
  const doc1 = new PDFDocument();
  const agreementPath = `docs/sale_agreement_${leadData.id}.pdf`;
  doc1.pipe(fs.createWriteStream(agreementPath));
  doc1.text(`Договор купли-продажи: ${propertyData.address}\nПродавец: Продавец\nПокупатель: ${leadData.buyerName}\nЦена: ${propertyData.price} ₽`);
  doc1.end();

  // Счет на аванс
  const doc2 = new PDFDocument();
  const invoicePath = `docs/advance_invoice_${leadData.id}.pdf`;
  doc2.pipe(fs.createWriteStream(invoicePath));
  doc2.text(`Счет на аванс: ${advance} ₽\nПокупатель: ${leadData.buyerName}\nОбъект: ${propertyData.address}`);
  doc2.end();
}