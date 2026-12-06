// One-off generator for public/favicon.ico — a 32x32 orange location pin
// matching src/app/icon.svg. Produces a valid multi-size ICO (16 + 32).
const fs = require('fs');
const path = require('path');

const W = 32;
const H = 32;

// Rasterize the pin into an RGBA buffer (simple, dependency-free).
function makeRGBA(size) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = size / W;
  const cx = 16 * scale;
  const cy = 13 * scale;
  const r = 8 * scale; // pin body radius
  const innerR = 2.6 * scale;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // Background: rounded light square (#FAFAFA)
      let [red, green, blue, alpha] = [250, 250, 250, 255];
      // Rounded corners -> transparent
      const rad = 8 * scale;
      const dx = Math.max(rad - x, x - (size - 1 - rad), 0);
      const dy = Math.max(rad - y, y - (size - 1 - rad), 0);
      if (dx * dx + dy * dy > rad * rad) alpha = 0;

      // Pin body (circle) + tail triangle approximation via distance to center
      const ddx = x - cx;
      const ddy = y - cy;
      const dist = Math.sqrt(ddx * ddx + ddy * ddy);
      const inTail = y >= cy && Math.abs(x - cx) <= (size - y) * 0.9 && y < 27 * scale;
      if (dist <= r || inTail) {
        [red, green, blue] = [232, 93, 68]; // #E85D44
      }
      // Inner white hole
      if (dist <= innerR) {
        [red, green, blue] = [255, 255, 255];
      }
      buf[i] = red;
      buf[i + 1] = green;
      buf[i + 2] = blue;
      buf[i + 3] = alpha;
    }
  }
  return buf;
}

// Build a PNG (uncompressed-ish via zlib) for each size.
const zlib = require('zlib');

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makePNG(size) {
  const rgba = makeRGBA(size);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  // raw with filter byte per row
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    raw[y * (1 + size * 4)] = 0;
    rgba.copy(raw, y * (1 + size * 4) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ICO container with PNG-encoded images (supported by all modern browsers).
const sizes = [16, 32];
const pngs = sizes.map((s) => makePNG(s));

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type = icon
header.writeUInt16LE(sizes.length, 4);

let offset = 6 + 16 * sizes.length;
const dirEntries = [];
pngs.forEach((png, idx) => {
  const size = sizes[idx];
  const entry = Buffer.alloc(16);
  entry[0] = size === 256 ? 0 : size; // width
  entry[1] = size === 256 ? 0 : size; // height
  entry[2] = 0; // palette
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += png.length;
  dirEntries.push(entry);
});

const ico = Buffer.concat([header, ...dirEntries, ...pngs]);
const out = path.join(__dirname, 'favicon.ico');
fs.writeFileSync(out, ico);
console.log('Wrote', out, ico.length, 'bytes');