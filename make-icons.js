#!/usr/bin/env node
/*
 * 만두 블록롤 아이콘 생성기 - 외부 라이브러리 없이 PNG를 직접 그려서 저장한다.
 * 사용법: node make-icons.js
 */
'use strict';
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

// ---------- 색 유틸 ----------
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// ---------- 슈퍼샘플 버퍼 ----------
const SS = 3;
function makeBuf(w, h) { return new Float32Array(w * h * 4); }
function blend(buf, i, c, a) {
  const ia = 1 - a;
  buf[i] = c[0] * a + buf[i] * ia;
  buf[i + 1] = c[1] * a + buf[i + 1] * ia;
  buf[i + 2] = c[2] * a + buf[i + 2] * ia;
  buf[i + 3] = a + buf[i + 3] * ia;
}
function fillPoly(buf, W, H, pts, c, alpha) {
  let y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  y0 = Math.max(0, Math.floor(y0 - 1));
  y1 = Math.min(H - 1, Math.ceil(y1 + 1));
  for (let y = y0; y <= y1; y++) {
    const yc = y + 0.5;
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) {
        xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xa = Math.max(0, Math.ceil(xs[i] - 0.5));
      const xb = Math.min(W - 1, Math.floor(xs[i + 1] - 0.5));
      for (let x = xa; x <= xb; x++) blend(buf, (y * W + x) * 4, c, alpha);
    }
  }
}
function diamond(cx, cy, hw, hh) {
  return [[cx, cy - hh], [cx + hw, cy], [cx, cy + hh], [cx - hw, cy]];
}

// ---------- 아이콘 그리기 ----------
function drawIcon(size, maskable) {
  const U = size * SS;
  const buf = makeBuf(U, U);
  // 배경: 남색 그라데이션 + 아래쪽 따뜻한 빛
  const top = rgb('#101736'), bot = rgb('#05060f');
  const warm = rgb('#f59e0b');
  for (let y = 0; y < U; y++) {
    for (let x = 0; x < U; x++) {
      let c = mix(top, bot, y / U);
      const dx = (x - U * 0.5) / U, dy = (y - U * 0.72) / U;
      const d = Math.sqrt(dx * dx + dy * dy);
      const g = Math.max(0, 1 - d * 2.2);
      c = mix(c, warm, g * g * 0.30);
      const i = (y * U + x) * 4;
      buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 1;
    }
  }
  const k = maskable ? 0.78 : 1;         // 마스커블은 안전 영역 안으로
  const cx = U / 2, cy = U / 2;
  const P = (x, y) => [cx + (x - 256) * k * U / 512, cy + (y - 256) * k * U / 512];
  const sc = (v) => v * k * U / 512;

  // 골인 구멍 (호박색 마름모 링 + 어두운 안쪽)
  const holeC = [256, 366];
  fillPoly(buf, U, U, diamond(...P(...holeC), sc(128), sc(64)), rgb('#fbbf24'), 0.22);
  fillPoly(buf, U, U, diamond(...P(...holeC), sc(104), sc(52)), rgb('#f5a623'), 0.95);
  fillPoly(buf, U, U, diamond(...P(...holeC), sc(80), sc(40)), rgb('#1a1206'), 1);

  // 서 있는 블록 (1x2x1)
  const bw = 84, bh = 42, H = 150;
  const bx = 256, by = 138; // 윗면 중심
  const topC = P(bx, by);
  const hw = sc(bw), hh = sc(bh), HH = sc(H);
  // 왼쪽 면
  fillPoly(buf, U, U, [
    [topC[0] - hw, topC[1]], [topC[0], topC[1] + hh],
    [topC[0], topC[1] + hh + HH], [topC[0] - hw, topC[1] + HH]
  ], rgb('#d9bd8a'), 1);
  // 오른쪽 면
  fillPoly(buf, U, U, [
    [topC[0] + hw, topC[1]], [topC[0], topC[1] + hh],
    [topC[0], topC[1] + hh + HH], [topC[0] + hw, topC[1] + HH]
  ], rgb('#bfa06c'), 1);
  // 윗면
  fillPoly(buf, U, U, diamond(topC[0], topC[1], hw, hh), rgb('#fdf3da'), 1);
  // 윗면 살짝 하이라이트
  fillPoly(buf, U, U, diamond(topC[0], topC[1] - hh * 0.25, hw * 0.55, hh * 0.45), rgb('#fffaf0'), 0.7);

  // 작은 반짝임
  fillPoly(buf, U, U, diamond(...P(150, 170), sc(8), sc(8)), rgb('#fbbf24'), 0.9);
  fillPoly(buf, U, U, diamond(...P(372, 230), sc(6), sc(6)), rgb('#93c5fd'), 0.8);

  // 다운샘플
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const i = ((y * SS + sy) * U + (x * SS + sx)) * 4;
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; a += buf[i + 3];
      }
      const n = SS * SS;
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n); out[o + 3] = Math.round(255 * Math.min(1, a / n));
    }
  }
  return out;
}

// ---------- PNG 인코딩 ----------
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
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(size, rgba) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// ---------- 실행 ----------
const dir = __dirname;
const jobs = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, false],
  ['favicon-32.png', 32, false]
];
for (const [name, size, maskable] of jobs) {
  const rgba = drawIcon(size, maskable);
  fs.writeFileSync(path.join(dir, name), encodePNG(size, rgba));
  console.log(name + ' (' + size + 'x' + size + ')');
}
