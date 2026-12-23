/**
 * Generates build/icon.ico (Windows multi-size icon) and assets/icon.png
 * for G-SMART FLASH (GREG-SMART IMARA TECHNOLOGIES) using pure Node.js.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function renderIconRGBA(size) {
  const buf = Buffer.alloc(size * size * 4);
  const bolt = [
    [144 / 256, 42 / 256],
    [74 / 256, 138 / 256],
    [124 / 256, 138 / 256],
    [110 / 256, 214 / 256],
    [184 / 256, 114 / 256],
    [132 / 256, 114 / 256],
  ];

  const radius = 0.2;
  const pad = 0.03;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const idx = (y * size + x) * 4;

      // Rounded rect SDF
      const dx = Math.max(Math.abs(nx - 0.5) - (0.5 - pad - radius), 0);
      const dy = Math.max(Math.abs(ny - 0.5) - (0.5 - pad - radius), 0);
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > radius) {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
        continue;
      }

      // Base dark blue gradient
      const t = (nx + ny) * 0.5;
      let r = Math.round(15 + t * 4);
      let g = Math.round(23 + t * 24);
      let b = Math.round(42 + t * 45);
      let a = 255;

      // Border glow
      if (dist > radius - 0.025) {
        r = Math.round(42 + (1 - t) * 40);
        g = Math.round(150 + (1 - t) * 45);
        b = 255;
      }

      // Dashed ring
      const cx = nx - 0.5;
      const cy = ny - 0.5;
      const cd = Math.sqrt(cx * cx + cy * cy);
      if (Math.abs(cd - 0.34) < 0.012) {
        const ang = Math.atan2(cy, cx);
        if (Math.sin(ang * 12) > 0) {
          r = 30;
          g = 70;
          b = 115;
        }
      }

      // Status dot top-right
      const dotDist = Math.sqrt((nx - 0.75) ** 2 + (ny - 0.25) ** 2);
      if (dotDist < 0.042) {
        r = 34;
        g = 197;
        b = 94;
      }

      // Lightning bolt
      if (pointInPolygon(nx, ny, bolt)) {
        r = Math.round(56 - t * 35);
        g = Math.round(189 - t * 65);
        b = Math.round(248 - t * 20);
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
  return buf;
}

function createICO(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;
  for (const { size, png } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...entries, ...pngBuffers.map((p) => p.png)]);
}

const buildDir = path.join(__dirname, '..', 'build');
const assetsDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(assetsDir, { recursive: true });

const sizes = [16, 32, 48, 64, 128, 256];
const pngs = sizes.map((size) => ({
  size,
  png: encodePNG(size, size, renderIconRGBA(size)),
}));

const ico = createICO(pngs);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
fs.writeFileSync(path.join(assetsDir, 'icon.png'), pngs[pngs.length - 1].png);
console.log('Generated build/icon.ico and assets/icon.png successfully.');
