import PDFDocument from 'pdfkit';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import pptxgen from 'pptxgenjs';

const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  html: 'text/html; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml'
};

function safeFilename(name, format) {
  const clean = String(name || 'gmst-document').replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'gmst-document';
  return clean.toLowerCase().endsWith('.' + format) ? clean : clean + '.' + format;
}
function csvCell(value) {
  const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
function toCsv(content) {
  let rows = content;
  if (typeof rows === 'string') {
    try { rows = JSON.parse(rows); } catch { return rows; }
  }
  if (!Array.isArray(rows) || !rows.length) throw new Error('CSV/XLSX content must be a JSON array of row objects.');
  const headers = [...new Set(rows.flatMap(row => Object.keys(row || {})))];
  return [headers.map(csvCell).join(','), ...rows.map(row => headers.map(key => csvCell(row?.[key])).join(','))].join('\r\n');
}
function textBlocks(content) {
  if (Array.isArray(content)) return content.map(x => typeof x === 'string' ? x : JSON.stringify(x));
  return String(content || '').split(/\r?\n/);
}
function makePdf(title, content) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 56, left: 58, right: 58 }, bufferPages: true });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.font('Helvetica-Bold').fontSize(22).text(String(title || 'Document'), { align: 'left' });
    doc.moveDown(1);
    doc.font('Helvetica').fontSize(11);
    for (const line of textBlocks(content)) {
      if (/^#{1,3}\s/.test(line)) {
        doc.moveDown(0.5).font('Helvetica-Bold').fontSize(15).text(line.replace(/^#{1,3}\s/, '')).font('Helvetica').fontSize(11);
      } else if (/^[-*]\s/.test(line)) {
        doc.text('• ' + line.replace(/^[-*]\s/, ''), { indent: 12 });
      } else {
        doc.text(line, { paragraphGap: 5 });
      }
    }
    doc.end();
  });
}
async function makeDocx(title, content) {
  const children = [new Paragraph({ text: String(title || 'Document'), heading: HeadingLevel.TITLE })];
  for (const line of textBlocks(content)) {
    if (/^#{1,3}\s/.test(line)) children.push(new Paragraph({ text: line.replace(/^#{1,3}\s/, ''), heading: HeadingLevel.HEADING_1 }));
    else if (/^[-*]\s/.test(line)) children.push(new Paragraph({ text: line.replace(/^[-*]\s/, ''), bullet: { indent: 360 } }));
    else children.push(new Paragraph({ children: [new TextRun(line)] }));
  }
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}
async function makeXlsx(content, title) {
  let rows = typeof content === 'string' ? JSON.parse(content) : content;
  if (!Array.isArray(rows) || !rows.length || rows.some(x => !x || typeof x !== 'object' || Array.isArray(x))) {
    throw new Error('XLSX content must be a JSON array of objects, one object per row.');
  }
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(String(title || 'Data').slice(0, 31));
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  sheet.columns = columns.map(key => ({ header: key, key, width: Math.min(42, Math.max(14, key.length + 4)) }));
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
async function makePptx(title, content) {
  let slides = typeof content === 'string' ? JSON.parse(content) : content;
  if (!Array.isArray(slides) || !slides.length) throw new Error('PPTX content must be a JSON array of slides with title and bullets.');
  const pptx = new pptxgen();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'GMST AI';
  pptx.subject = String(title || 'Presentation');
  pptx.theme = { headFontFace: 'Aptos Display', bodyFontFace: 'Aptos', lang: 'en-US' };
  for (const item of slides) {
    const slide = pptx.addSlide();
    slide.addText(String(item.title || title || ''), { x: 0.6, y: 0.45, w: 12, h: 0.8, fontFace: 'Aptos Display', fontSize: 26, bold: true, breakLine: false });
    const bullets = Array.isArray(item.bullets) ? item.bullets : item.body ? [item.body] : [];
    if (bullets.length) slide.addText(bullets.map(text => ({ text: String(text), options: { bullet: { indent: 18 }, hanging: 4, breakLine: true } })), { x: 0.9, y: 1.55, w: 11.3, h: 5.1, fontFace: 'Aptos', fontSize: 18, paraSpaceAfterPt: 12, valign: 'top' });
  }
  return Buffer.from(await pptx.write({ outputType: 'nodebuffer' }));
}

export async function createFile({ format, filename, title, content }) {
  const type = String(format || '').toLowerCase();
  if (!Object.hasOwn(MIME, type)) throw new Error('Supported formats: PDF, DOCX, XLSX, PPTX, CSV, TXT, Markdown, HTML, JSON and SVG.');
  let buffer;
  if (type === 'pdf') buffer = await makePdf(title, content);
  else if (type === 'docx') buffer = await makeDocx(title, content);
  else if (type === 'xlsx') buffer = await makeXlsx(content, title);
  else if (type === 'pptx') buffer = await makePptx(title, content);
  else if (type === 'csv') buffer = Buffer.from(toCsv(content), 'utf8');
  else if (type === 'html' || type === 'svg') buffer = Buffer.from(String(content || ''), 'utf8');
  else if (type === 'json') buffer = Buffer.from(typeof content === 'string' ? content : JSON.stringify(content, null, 2), 'utf8');
  else buffer = Buffer.from(textBlocks(content).join('\n'), 'utf8');
  return { buffer, filename: safeFilename(filename || title, type), mimetype: MIME[type] };
}
