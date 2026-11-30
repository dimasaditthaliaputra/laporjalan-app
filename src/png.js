// Pembuat PNG sederhana untuk foto placeholder data fiktif (tanpa dependensi).
import zlib from 'node:zlib';

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function makePng(width, height, pixel) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  let o = 0;
  for (let y = 0; y < height; y++) {
    raw[o++] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Jalan berlubang (sebelum): aspal gelap dengan lubang cokelat.
export function fotoSebelum(seed = 0) {
  const cx = 150 + (seed % 5) * 6;
  return makePng(320, 200, (x, y) => {
    const noise = ((x * 7 + y * 13 + seed * 31) % 17) - 8;
    const dx = (x - cx) / 70;
    const dy = (y - 105) / 38;
    if (dx * dx + dy * dy < 1) return [96 + noise, 64 + noise, 40 + noise];
    return [70 + noise, 72 + noise, 76 + noise];
  });
}

// Jalan mulus (sesudah): aspal baru dengan marka putus-putus.
export function fotoSesudah(seed = 0) {
  return makePng(320, 200, (x, y) => {
    const noise = ((x * 5 + y * 11 + seed * 17) % 9) - 4;
    if (Math.abs(y - 100) < 3 && Math.floor(x / 28) % 2 === 0) return [235, 235, 225];
    return [48 + noise, 50 + noise, 54 + noise];
  });
}
