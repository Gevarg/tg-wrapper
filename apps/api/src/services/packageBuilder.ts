import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import type { RenderedCard } from './cardRenderer.js';

const PDF_PAGE_WIDTH = 540;
const PDF_PAGE_HEIGHT = 960;

export async function buildZipPackage(cards: readonly RenderedCard[]): Promise<Buffer> {
  const zip = new JSZip();
  for (const card of cards) {
    zip.file(card.filename, card.png);
  }
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export async function buildPdfPackage(cards: readonly RenderedCard[]): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Итоги года 2026 — Telegram');
  pdfDoc.setCreator('tg-recap');

  for (const card of cards) {
    const embeddedPng = await pdfDoc.embedPng(card.png);
    const page = pdfDoc.addPage([PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT]);
    page.drawImage(embeddedPng, {
      x: 0,
      y: 0,
      width: PDF_PAGE_WIDTH,
      height: PDF_PAGE_HEIGHT,
    });
  }

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}
