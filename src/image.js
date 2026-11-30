// Membuang metadata (EXIF/GPS, XMP, IPTC, komentar, teks) dari JPEG/PNG sebelum disimpan.
// Foto dari ponsel biasanya memuat koordinat GPS dan model perangkat; itu data pribadi yang tidak kita perlukan.
// Sekaligus memvalidasi struktur berkas: berkas terpotong/rusak ditolak.
import { HttpError } from './validate.js';

const rusak = () => new HttpError(400, 'Berkas foto rusak atau tidak valid');

// JPEG: buang APP1 (EXIF/XMP), APP13 (IPTC/Photoshop) dan COM. Segmen lain (termasuk ICC/JFIF) dipertahankan.
const JPEG_DROP = new Set([0xe1, 0xed, 0xfe]);

function stripJpeg(buf) {
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw rusak();
    while (buf[i + 1] === 0xff) i++; // padding 0xFF
    const marker = buf[i + 1];
    if (marker === undefined) throw rusak();
    if (marker === 0xd9) { out.push(buf.subarray(i, i + 2)); return Buffer.concat(out); } // EOI
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { out.push(buf.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > buf.length) throw rusak();
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) throw rusak();
    if (marker === 0xda) { // SOS: sisanya data gambar; salin apa adanya sampai akhir
      const rest = buf.subarray(i);
      if (rest[rest.length - 2] !== 0xff || rest[rest.length - 1] !== 0xd9) throw rusak();
      out.push(rest);
      return Buffer.concat(out);
    }
    if (!JPEG_DROP.has(marker)) out.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  throw rusak();
}

// PNG: buang chunk eXIf, tEXt, zTXt, iTXt, tIME. Chunk lain dipertahankan beserta CRC-nya.
const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function stripPng(buf) {
  const out = [buf.subarray(0, 8)];
  let i = 8;
  let sawEnd = false;
  while (i < buf.length) {
    if (i + 12 > buf.length) throw rusak();
    const len = buf.readUInt32BE(i);
    const end = i + 12 + len;
    if (end > buf.length) throw rusak();
    const type = buf.toString('latin1', i + 4, i + 8);
    if (!PNG_DROP.has(type)) out.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') { sawEnd = true; break; }
  }
  if (!sawEnd || i !== buf.length) throw rusak();
  return Buffer.concat(out);
}

export function stripMetadata(buf, mime) {
  return mime === 'image/png' ? stripPng(buf) : stripJpeg(buf);
}
