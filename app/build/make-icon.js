'use strict';
/* 生成应用图标：256×256 PNG 与内嵌 PNG 的 ICO（不依赖任何第三方库） */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const S = 256;

function hex(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

const INK = hex('#2F6B57');
const PAPER = hex('#F7F4EC');
const PAGE = hex('#FFFDF7');
const LINE = hex('#C9D8CE');

const buf = Buffer.alloc(S * S * 4, 0);

function put(x, y, c, a) {
  if (x < 0 || y < 0 || x >= S || y >= S) return;
  const i = (y * S + x) * 4;
  const alpha = a === undefined ? 255 : a;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
  buf[i + 3] = alpha;
}

function roundRect(x0, y0, x1, y1, r, color) {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const inX = x < x0 + r || x > x1 - r - 1;
      const inY = y < y0 + r || y > y1 - r - 1;
      if (inX && inY) {
        const cx = x < x0 + r ? x0 + r : x1 - r - 1;
        const cy = y < y0 + r ? y0 + r : y1 - r - 1;
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > r * r) continue;
      }
      put(x, y, color);
    }
  }
}

// 底色圆角方块
roundRect(8, 8, 248, 248, 52, INK);

// 书页（左侧书脊更深）
roundRect(58, 54, 198, 202, 12, PAPER);
roundRect(58, 54, 92, 202, 12, PAGE);

// 书脊分割线
for (let y = 62; y < 196; y++) put(92, y, LINE);

// 三行文字线
const rows = [86, 112, 138, 164];
rows.forEach((y, idx) => {
  const right = idx === rows.length - 1 ? 150 : 176;
  for (let x = 106; x < right; x++) {
    put(x, y, LINE);
    put(x, y + 1, LINE);
  }
});

// 书签
for (let y = 54; y < 120; y++) {
  const w = y < 108 ? 16 : Math.max(0, 16 - (y - 108) * 2);
  for (let x = 0; x < w; x++) put(160 + x, y, hex('#C08A2E'));
}

function png(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(body) >>> 0, 0);
    return Buffer.concat([len, body, crcBuf]);
  }
  let table = null;
  function crc32(b) {
    if (!table) {
      table = [];
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
      }
    }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const pngBuf = png(S, S, buf);
const ico = Buffer.alloc(22);
ico.writeUInt16LE(0, 0);
ico.writeUInt16LE(1, 2);
ico.writeUInt16LE(1, 4);
ico[6] = 0; // 256 宽
ico[7] = 0; // 256 高
ico[8] = 0;
ico[9] = 0;
ico.writeUInt16LE(1, 10);
ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(pngBuf.length, 14);
ico.writeUInt32LE(22, 18);

const outDir = __dirname;
fs.writeFileSync(path.join(outDir, 'icon.png'), pngBuf);
fs.writeFileSync(path.join(outDir, 'icon.ico'), Buffer.concat([ico, pngBuf]));
console.log('icon.png ' + pngBuf.length + ' bytes, icon.ico ' + (pngBuf.length + 22) + ' bytes');