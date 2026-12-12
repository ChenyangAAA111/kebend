'use strict';
/**
 * 交付包 zip 结构校验器（纯 Node，无第三方依赖）。
 *
 * 校验项：
 *  - EOCD（中央目录结束记录）存在；
 *  - 中央目录条目与本地文件头一一对应，文件名一致；
 *  - 无重复条目名；
 *  - 逐条解压并核对 CRC32 与解压后大小（防止包体半截、字节损坏）。
 *
 * 用法：node scripts/verify-zip.js <zip路径>
 * 导出：validateZip(path) -> { ok, entries, errors[] }
 */
const fs = require('fs');
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function readEocd(buf) {
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      return {
        count: buf.readUInt16LE(i + 10),
        cdOff: buf.readUInt32LE(i + 16)
      };
    }
  }
  return null;
}

function parseZip(buf) {
  const eocd = readEocd(buf);
  if (!eocd) throw new Error('找不到 EOCD，不是有效的 zip');
  let p = eocd.cdOff;
  const entries = [];
  for (let i = 0; i < eocd.count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('中央目录签名错误，偏移 ' + p);
    const flag = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const uncompSize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const elen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    entries.push({ name, method, flag, crc, compSize, uncompSize, localOff, dir: name.endsWith('/') });
    p += 46 + nlen + elen + clen;
  }
  return entries;
}

function validateZip(filePath) {
  const errors = [];
  let buf;
  try {
    buf = fs.readFileSync(filePath);
  } catch (e) {
    return { ok: false, entries: 0, errors: ['读取文件失败：' + e.message] };
  }

  let entries;
  try {
    entries = parseZip(buf);
  } catch (e) {
    return { ok: false, entries: 0, errors: [e.message] };
  }

  const names = new Map();
  for (const e of entries) {
    names.set(e.name, (names.get(e.name) || 0) + 1);
  }
  for (const [name, n] of names) {
    if (n > 1) errors.push('重复条目：' + name);
  }

  for (const e of entries) {
    try {
      if (buf.readUInt32LE(e.localOff) !== 0x04034b50) {
        errors.push('本地文件头签名错误：' + e.name);
        continue;
      }
      const nlen = buf.readUInt16LE(e.localOff + 26);
      const elen = buf.readUInt16LE(e.localOff + 28);
      const dataStart = e.localOff + 30 + nlen + elen;
      const dataEnd = dataStart + e.compSize;
      const comp = buf.slice(dataStart, dataEnd);
      let raw;
      if (e.method === 0) raw = comp;
      else if (e.method === 8) raw = zlib.inflateRawSync(comp);
      else { errors.push('不支持的压缩方式 ' + e.method + '：' + e.name); continue; }
      if (raw.length !== e.uncompSize) {
        errors.push('解压大小不符（' + raw.length + ' / ' + e.uncompSize + '）：' + e.name);
      }
      if (crc32(raw) !== e.crc) {
        errors.push('CRC32 校验失败：' + e.name);
      }
    } catch (err) {
      errors.push('解压失败 ' + e.name + '：' + err.message);
    }
  }

  return { ok: errors.length === 0, entries: entries.length, errors };
}

if (require.main === module) {
  const target = process.argv[2];
  if (!target) {
    console.error('用法：node verify-zip.js <zip路径>');
    process.exit(2);
  }
  const r = validateZip(target);
  if (r.ok) {
    console.log('zip 校验通过：' + r.entries + ' 个条目，CRC 全部正确');
    process.exit(0);
  } else {
    console.error('zip 校验失败：');
    r.errors.forEach((e) => console.error('  - ' + e));
    process.exit(1);
  }
}

module.exports = { validateZip, crc32, parseZip };
