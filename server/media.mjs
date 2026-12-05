import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import PDFDocument from 'pdfkit';

const require = createRequire(import.meta.url);
const font = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const bold = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
/** @type {import('sharp').SharpOptions} */
const limits = { limitInputPixels: 24_000_000, failOn: 'warning' };
const maxBytes = 10 * 1024 * 1024;
const pngChunks = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'iCCP', 'sRGB', 'gAMA', 'cHRM', 'sBIT', 'cICP', 'mDCv', 'cLLi']);
const webpChunks = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ICCP']);
let processing = 0;
const pending = [];

function invalid() {
  return Object.assign(new Error('Выберите фотографию JPEG, PNG или WebP до 10 МБ и 24 Мп.'), {status: 422});
}

async function bounded(work) {
  if (processing >= 2) {
    if (pending.length >= 8) throw Object.assign(new Error('Обработка фотографий занята. Попробуйте ещё раз.'), {status: 503});
    await new Promise(resolve => pending.push(resolve));
  } else {
    processing++;
  }
  try {
    return await work();
  } finally {
    const next = pending.shift();
    if (next) next();
    else processing--;
  }
}

// A fresh TIFF with exactly one EXIF entry. It does not copy user EXIF.
function orientationTiff(value) {
  const tiff = Buffer.from('49492a0008000000010012010300010000000100000000000000', 'hex');
  tiff.writeUInt16LE(value, 18);
  return tiff;
}

function cleanJpeg(input, orientation) {
  const parts = [input.subarray(0, 2)];
  if (orientation > 1) {
    const exif = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), orientationTiff(orientation)]);
    const header = Buffer.from([0xff, 0xe1, 0, 0]);
    header.writeUInt16BE(exif.length + 2, 2);
    parts.push(header, exif);
  }
  let cursor = 2;
  while (cursor < input.length) {
    const start = cursor;
    if (input[cursor++] !== 0xff) throw invalid();
    while (input[cursor] === 0xff) cursor++;
    const marker = input[cursor++];
    if (marker === 0xd9) {
      parts.push(input.subarray(start, cursor));
      return Buffer.concat(parts);
    }
    if (cursor + 2 > input.length) throw invalid();
    const length = input.readUInt16BE(cursor);
    const end = cursor + length;
    if (length < 2 || end > input.length) throw invalid();
    const body = input.subarray(cursor + 2, end);
    const icc = marker === 0xe2 && body.subarray(0, 12).toString('ascii') === 'ICC_PROFILE\0';
    const adobe = marker === 0xee && body.length === 12 && body.subarray(0, 5).toString('ascii') === 'Adobe';
    const imageData = (marker < 0xe0 || marker > 0xef) && marker !== 0xfe;
    if (icc || adobe || imageData) parts.push(input.subarray(start, end));
    cursor = end;
    if (marker !== 0xda) continue;

    // Scan bytes are already compressed. Keep entropy, escaped FF and restart
    // markers unchanged; progressive images have multiple SOS segments.
    const entropyStart = cursor;
    while (cursor < input.length) {
      const next = input.indexOf(0xff, cursor);
      if (next < 0) throw invalid();
      cursor = next + 1;
      while (input[cursor] === 0xff) cursor++;
      if (input[cursor] !== 0 && !(input[cursor] >= 0xd0 && input[cursor] <= 0xd7)) {
        parts.push(input.subarray(entropyStart, next));
        cursor = next;
        break;
      }
      cursor++;
    }
  }
  throw invalid();
}

function pngOrientation(orientation) {
  const payload = Buffer.concat([Buffer.from('eXIf'), orientationTiff(orientation)]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const size = Buffer.alloc(4);
  size.writeUInt32BE(payload.length - 4);
  const check = Buffer.alloc(4);
  check.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([size, payload, check]);
}

function cleanPng(input, orientation) {
  const parts = [input.subarray(0, 8)];
  let cursor = 8;
  while (cursor + 12 <= input.length) {
    const length = input.readUInt32BE(cursor);
    const type = input.toString('ascii', cursor + 4, cursor + 8);
    const end = cursor + length + 12;
    if (end > input.length || type === 'acTL') throw invalid();
    if (pngChunks.has(type)) parts.push(input.subarray(cursor, end));
    if (type === 'IHDR' && orientation > 1) parts.push(pngOrientation(orientation));
    if (type === 'IEND') return Buffer.concat(parts);
    cursor = end;
  }
  throw invalid();
}

function cleanWebp(input, orientation) {
  const parts = [Buffer.from(input.subarray(0, 12))];
  const limit = input.readUInt32LE(4) + 8;
  let cursor = 12;
  if (limit > input.length) throw invalid();
  while (cursor + 8 <= limit) {
    const type = input.toString('ascii', cursor, cursor + 4);
    const length = input.readUInt32LE(cursor + 4);
    const end = cursor + 8 + length + (length % 2);
    if (end > limit || type === 'ANIM' || type === 'ANMF') throw invalid();
    if (webpChunks.has(type)) {
      const chunk = Buffer.from(input.subarray(cursor, end));
      if (type === 'VP8X') {
        chunk[8] &= ~0x0c;
        if (orientation > 1) chunk[8] |= 0x08;
      }
      parts.push(chunk);
    }
    cursor = end;
  }
  if (cursor !== limit) throw invalid();
  if (orientation > 1) {
    const data = orientationTiff(orientation);
    const header = Buffer.from('EXIF0000');
    header.writeUInt32LE(data.length, 4);
    parts.push(header, data);
  }
  const output = Buffer.concat(parts);
  output.writeUInt32LE(output.length - 8, 4);
  return output;
}

async function pixelHash(input) {
  const hash = createHash('sha256');
  for await (const chunk of sharp(input, limits).autoOrient().ensureAlpha().raw()) hash.update(chunk);
  return hash.digest('hex');
}

export async function cleanPhoto(input) {
  if (!Buffer.isBuffer(input) || !input.length || input.length > maxBytes) throw invalid();
  return bounded(async () => {
    try {
      const meta = await sharp(input, limits).metadata();
      if ((meta.pages || 1) !== 1 || !['jpeg', 'webp', 'png'].includes(meta.format)) throw invalid();
      const clean = {jpeg: cleanJpeg, png: cleanPng, webp: cleanWebp}[meta.format](input, meta.orientation || 1);
      // Fully decode the sanitized original to reject incomplete images.
      const sourceHash = await pixelHash(clean);
      let bytes = clean;
      let format = meta.format;
      if (meta.depth === 'uchar' && !['cmyk', 'grey16', 'rgb16'].includes(meta.space)) {
        const alternative = await sharp(clean, limits).autoOrient().keepIccProfile().webp({lossless: true}).toBuffer();
        if (alternative.length < clean.length) {
          const info = await sharp(alternative, limits).metadata();
          const sameProfile = Buffer.from(info.icc || []).equals(Buffer.from(meta.icc || []));
          if (sameProfile && sourceHash === await pixelHash(alternative)) {
            bytes = alternative;
            format = 'webp';
          }
        }
      }
      return {bytes, format, width: meta.autoOrient.width, height: meta.autoOrient.height};
    } catch {
      throw invalid();
    }
  });
}

const greetings = {
  birthday: 'С днём рождения!', 'new-year': 'С Новым годом!', 'march-8': 'С 8 Марта!',
  'february-23': 'С 23 Февраля!', anniversary: 'С юбилеем!', wedding: 'С днём свадьбы!',
  valentine: 'С Днём влюблённых!',
};

export function renderPdf(card, photoBuffer) {
  return bounded(async () => {
    const photo = photoBuffer
      ? await sharp(photoBuffer, limits).autoOrient().resize({width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true}).png().toBuffer()
      : null;
    const pdf = new PDFDocument({
      size: 'A4', margin: 54, compress: true,
      info: {Title: 'Открытка от души', Author: 'От души'},
    });
    const chunks = [];
    const finished = new Promise((resolve, reject) => {
      pdf.on('data', chunk => chunks.push(chunk));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);
    });
    pdf.font(font);
    pdf.fillColor('#A74233').fontSize(14).text('От души');
    pdf.moveDown(1.3);
    pdf.font(bold).fontSize(24).text(greetings[card.holiday] || 'С праздником!');
    pdf.fillColor('#263248').fontSize(21).text(card.name || '');
    pdf.moveDown(0.7);
    if (photo) {
      const image = pdf.openImage(photo);
      const height = Math.min(220, 400 / image.width * image.height);
      pdf.image(image, pdf.x, pdf.y, {height});
      pdf.y += height + 18;
    }
    for (const wish of [card, ...(card.wishes || [])]) {
      if (!wish.message && !wish.signature) continue;
      const messageHeight = pdf.font(font).fontSize(13).heightOfString(wish.message || '', {lineGap: 3});
      const signatureHeight = pdf.font(bold).fontSize(11).heightOfString(wish.signature || '');
      const blockHeight = messageHeight + signatureHeight + 8;
      const available = pdf.page.height - pdf.page.margins.bottom;
      if (blockHeight <= available - pdf.page.margins.top && pdf.y + blockHeight > available) pdf.addPage();
      pdf.font(font).fontSize(13).fillColor('#263248').text(wish.message || '', {lineGap: 3});
      pdf.moveDown(0.2);
      pdf.font(bold).fontSize(11).fillColor('#A74233').text(wish.signature || '');
      pdf.moveDown(1.3);
    }
    pdf.end();
    return finished;
  });
}
