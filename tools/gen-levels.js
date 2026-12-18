#!/usr/bin/env node
/*
 * 만두 블록롤 - 레벨 생성기 + BFS 검증
 *
 * 타일 문자:
 *   '#' 바닥   '.' 구멍   'G' 골인 구멍   'S' 스위치
 *   'B' 다리(스위치 켜짐일 때만)   'F' 균열(세워서 서면 추락)
 *   'P' 포털 A   'Q' 포털 B
 *
 * 블록 상태: x, z, o(0=세움 1=가로X 2=가로Z), bridges(다리 켜짐)
 * 사용법: node tools/gen-levels.js [출력파일]
 */
'use strict';
const fs = require('fs');

// ---------- RNG ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const ri = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));

// ---------- 블록 이동 ----------
// dir: 0=동(+x) 1=서(-x) 2=남(+z) 3=북(-z)
function cellsOf(s) {
  if (s.o === 0) return [[s.x, s.z]];
  if (s.o === 1) return [[s.x, s.z], [s.x + 1, s.z]];
  return [[s.x, s.z], [s.x, s.z + 1]];
}
function roll(s, dir) {
  const n = { x: s.x, z: s.z, o: s.o, bridges: s.bridges };
  if (s.o === 0) {
    if (dir === 0) { n.o = 1; n.x = s.x + 1; }
    else if (dir === 1) { n.o = 1; n.x = s.x - 2; }
    else if (dir === 2) { n.o = 2; n.z = s.z + 1; }
    else { n.o = 2; n.z = s.z - 2; }
  } else if (s.o === 1) {
    if (dir === 0) { n.o = 0; n.x = s.x + 2; }
    else if (dir === 1) { n.o = 0; n.x = s.x - 1; }
    else if (dir === 2) { n.z = s.z + 1; }
    else { n.z = s.z - 1; }
  } else {
    if (dir === 0) { n.x = s.x + 1; }
    else if (dir === 1) { n.x = s.x - 1; }
    else if (dir === 2) { n.o = 0; n.z = s.z + 2; }
    else { n.o = 0; n.z = s.z - 1; }
  }
  return n;
}

function tileAt(L, x, z) {
  if (x < 0 || z < 0 || x >= L.w || z >= L.h) return '.';
  return L.grid[z][x];
}

function valid(L, s, opts) {
  for (const [x, z] of cellsOf(s)) {
    const t = tileAt(L, x, z);
    if (t === '.') return false;
    if (t === 'B' && !s.bridges) return false;
    if (t === 'F' && s.o === 0 && !opts.fragileFloor) return false;
  }
  return true;
}

function applyMove(L, s, dir, opts) {
  const before = cellsOf(s);
  let n = roll(s, dir);
  if (!valid(L, n, opts)) return null;
  let tele = false;
  if (!opts.noPortal && n.o === 0) {
    const t = tileAt(L, n.x, n.z);
    if (t === 'P' && L.pb) { n.x = L.pb[0]; n.z = L.pb[1]; tele = true; }
    else if (t === 'Q' && L.pa) { n.x = L.pa[0]; n.z = L.pa[1]; tele = true; }
  }
  const after = cellsOf(n);
  let bridges = s.bridges;
  const beforeSet = new Set(before.map(c => c[0] + ',' + c[1]));
  for (const [x, z] of after) {
    if (!beforeSet.has(x + ',' + z) && tileAt(L, x, z) === 'S' && !opts.noSwitch) {
      bridges = !bridges;
    }
  }
  n = { x: n.x, z: n.z, o: n.o, bridges, tele };
  if (!valid(L, n, opts)) return null;
  if (n.o === 0 && tileAt(L, n.x, n.z) === 'G') n.win = true;
  return n;
}

// ---------- BFS ----------
function solve(L, opts) {
  opts = Object.assign({ noPortal: false, noSwitch: false, fragileFloor: false }, opts || {});
  const start = { x: L.s[0], z: L.s[1], o: L.s[2], bridges: false };
  if (!valid(L, start, opts)) return null;
  if (start.o === 0 && tileAt(L, start.x, start.z) === 'G') return null;
  const key = s => s.x + ',' + s.z + ',' + s.o + ',' + s.bridges;
  const prev = new Map([[key(start), null]]);
  const q = [start];
  for (let qi = 0; qi < q.length; qi++) {
    const s = q[qi];
    if (s.win) {
      const path = [], states = [];
      let cur = s;
      while (cur) {
        states.unshift(cur);
        const p = prev.get(key(cur));
        if (!p) break;
        path.unshift(p.dir);
        cur = p.s;
      }
      return { len: path.length, path, states };
    }
    for (let d = 0; d < 4; d++) {
      const n = applyMove(L, s, d, opts);
      if (!n) continue;
      const nk = key(n);
      if (prev.has(nk)) continue;
      prev.set(nk, { s, dir: d });
      q.push(n);
    }
  }
  return null;
}

// ---------- 보드 생성 ----------
function largestComponent(grid, w, h) {
  const comp = Array.from({ length: h }, () => Array(w).fill(-1));
  let best = null, bestSize = 0, id = 0;
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    if (grid[z][x] !== '#' || comp[z][x] !== -1) continue;
    const cells = [[x, z]];
    comp[z][x] = id;
    for (let i = 0; i < cells.length; i++) {
      const [cx, cz] = cells[i];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        if (grid[nz][nx] !== '#' || comp[nz][nx] !== -1) continue;
        comp[nz][nx] = id;
        cells.push([nx, nz]);
      }
    }
    if (cells.length > bestSize) { bestSize = cells.length; best = cells; }
    id++;
  }
  return best;
}

function distMap(w, h, floorSet, sx, sz) {
  const d = Array.from({ length: h }, () => Array(w).fill(-1));
  d[sz][sx] = 0;
  const q = [[sx, sz]];
  for (let i = 0; i < q.length; i++) {
    const [x, z] = q[i];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      if (!floorSet.has(nx + ',' + nz) || d[nz][nx] !== -1) continue;
      d[nz][nx] = d[z][x] + 1;
      q.push([nx, nz]);
    }
  }
  return d;
}

function setTile(L, x, z, ch) {
  const row = L.grid[z].split('');
  row[x] = ch;
  L.grid[z] = row.join('');
}

// 기본 보드 (시작/골인 포함)
function makeBase(rng, w, h, p) {
  const grid = [];
  for (let z = 0; z < h; z++) {
    const row = [];
    for (let x = 0; x < w; x++) row.push(rng() < p ? '#' : '.');
    grid.push(row);
  }
  const comp = largestComponent(grid, w, h);
  if (!comp || comp.length < 16) return null;
  const keep = new Set(comp.map(c => c[0] + ',' + c[1]));
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    if (grid[z][x] === '#' && !keep.has(x + ',' + z)) grid[z][x] = '.';
  }
  const start = pick(rng, comp);
  const dm = distMap(w, h, keep, start[0], start[1]);
  const far = comp.filter(c => dm[c[1]][c[0]] >= 4);
  if (!far.length) return null;
  const goal = pick(rng, far);
  grid[goal[1]][goal[0]] = 'G';
  const L = {
    w, h,
    grid: grid.map(r => r.join('')),
    s: [start[0], start[1], pick(rng, [0, 0, 1, 2])],
    pa: null, pb: null,
  };
  return { L, floor: comp, start, goal };
}

// 경로 위에 균열 배치 (세워서 서는 칸) - 우회를 강제
function placeFragile(L, rng, base, count) {
  let placed = 0;
  for (let attempt = 0; attempt < 40 && placed < count; attempt++) {
    const flat = solve(L, { fragileFloor: true });
    if (!flat) break;
    const upright = flat.states.filter(s => s.o === 0);
    if (!upright.length) break;
    const cand = upright.filter(s => {
      const t = tileAt(L, s.x, s.z);
      return t === '#' && !(s.x === L.s[0] && s.z === L.s[1]);
    });
    if (!cand.length) break;
    const c = pick(rng, cand);
    setTile(L, c.x, c.z, 'F');
    if (solve(L)) placed++;
    else setTile(L, c.x, c.z, '#');
  }
  return placed;
}

// 경로 위 두 지점에 포털 배치 - 지름길이 실제로 쓰이게
function placePortals(L, rng) {
  const sol = solve(L);
  if (!sol) return false;
  const upright = sol.states.filter(s => s.o === 0);
  if (upright.length < 2) return false;
  for (let attempt = 0; attempt < 30; attempt++) {
    const i = ri(rng, 0, upright.length - 2);
    const j = ri(rng, i + 1, upright.length - 1);
    const a = upright[i], b = upright[j];
    if (a.x === b.x && a.z === b.z) continue;
    if (a.x === L.s[0] && a.z === L.s[1]) continue;
    if (b.x === L.s[0] && b.z === L.s[1]) continue;
    const ta = tileAt(L, a.x, a.z), tb = tileAt(L, b.x, b.z);
    if (ta !== '#' || tb !== '#') continue;
    L.pa = [a.x, a.z]; L.pb = [b.x, b.z];
    setTile(L, a.x, a.z, 'P');
    setTile(L, b.x, b.z, 'Q');
    const res = solve(L);
    if (res && res.states.some(s => s.tele)) return true;
    setTile(L, a.x, a.z, '#');
    setTile(L, b.x, b.z, '#');
    L.pa = L.pb = null;
  }
  return false;
}

function makeCandidate(rng, tier) {
  const cfg = {
    1: { w: 5, h: 5, p: 0.70, switches: 0, bridges: 0, fragile: 0, portals: false },
    2: { w: 7, h: 6, p: 0.66, switches: 1, bridges: 3, fragile: 0, portals: false },
    3: { w: 7, h: 7, p: 0.68, switches: 0, bridges: 0, fragile: 3, portals: false },
    4: { w: 8, h: 7, p: 0.64, switches: 1, bridges: 3, fragile: 2, portals: true },
  }[tier];
  const base = makeBase(rng, cfg.w, cfg.h, cfg.p);
  if (!base) return null;
  const L = base.L;
  const used = new Set([base.start[0] + ',' + base.start[1], base.goal[0] + ',' + base.goal[1]]);

  const freeCell = (pred) => {
    for (let t = 0; t < 80; t++) {
      const c = pick(rng, base.floor);
      const k = c[0] + ',' + c[1];
      if (used.has(k)) continue;
      if (pred && !pred(c)) continue;
      used.add(k);
      return c;
    }
    return null;
  };

  for (let i = 0; i < cfg.switches; i++) {
    const c = freeCell(c => L.grid[c[1]][c[0]] === '#');
    if (!c) return null;
    setTile(L, c[0], c[1], 'S');
  }
  let placedB = 0;
  const isFloorish = (x, z) => x >= 0 && z >= 0 && x < L.w && z < L.h && L.grid[z][x] !== '.';
  for (let t = 0; t < 400 && placedB < cfg.bridges; t++) {
    const x = ri(rng, 0, L.w - 1), z = ri(rng, 0, L.h - 1);
    if (L.grid[z][x] !== '.') continue;
    let adj = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (isFloorish(x + dx, z + dz)) adj++;
    if (adj < 2) continue;
    setTile(L, x, z, 'B');
    placedB++;
  }
  if (placedB < cfg.bridges) return null;

  if (cfg.fragile) {
    const placedF = placeFragile(L, rng, base, cfg.fragile);
    if (placedF < 1) return null;
  }
  if (cfg.portals) { if (!placePortals(L, rng)) return null; }
  return L;
}

// ---------- 판정 ----------
function evaluate(L, tier) {
  const sol = solve(L);
  if (!sol) return null;
  const bands = { 1: [5, 14], 2: [8, 24], 3: [8, 24], 4: [10, 30] };
  const [minL, maxL] = bands[tier];
  if (sol.len < minL || sol.len > maxL) return null;
  const has = ch => L.grid.some(r => r.includes(ch));
  if (has('S')) {
    if (solve(L, { noSwitch: true })) return null;
  }
  if (has('F')) {
    const flat = solve(L, { fragileFloor: true });
    if (!flat || flat.len >= sol.len) return null; // 균열이 우회를 강제해야 함
  }
  if (L.pa) {
    if (!sol.states.some(s => s.tele)) return null;
  }
  return { len: sol.len };
}

// ---------- 실행 ----------
function main() {
  const target = { 1: 12, 2: 20, 3: 20, 4: 28 };
  const levels = [];
  const seen = new Set();
  let seed = 20261218;
  for (const tier of [1, 2, 3, 4]) {
    let made = 0, tries = 0;
    while (made < target[tier] && tries < 40000) {
      tries++;
      const rng = mulberry32(seed++);
      const L = makeCandidate(rng, tier);
      if (!L) continue;
      const sig = L.w + 'x' + L.h + ':' + L.grid.join('/') + ':' + L.s.join(',');
      if (seen.has(sig)) continue;
      const res = evaluate(L, tier);
      if (!res) continue;
      seen.add(sig);
      levels.push({ t: tier, g: L.grid, s: L.s, opt: res.len });
      made++;
    }
    console.log(`tier ${tier}: ${made}/${target[tier]} (${tries} tries)`);
  }
  // 티어 안에서 최적 수 오름차순 = 난이도 순
  const byTier = { 1: [], 2: [], 3: [], 4: [] };
  levels.forEach(l => byTier[l.t].push(l));
  const sorted = [];
  for (const t of [1, 2, 3, 4]) {
    byTier[t].sort((a, b) => a.opt - b.opt);
    sorted.push(...byTier[t]);
  }
  levels.length = 0;
  levels.push(...sorted);
  const out = process.argv[2];
  if (out) {
    const body = JSON.stringify(levels);
    fs.writeFileSync(out, out.endsWith('.js') ? 'var LEVELS = ' + body + ';\n' : body);
    console.log('wrote ' + out);
  }
  else console.log('const LEVELS = ' + JSON.stringify(levels) + ';');
}

if (require.main === module) main();

module.exports = { mulberry32, makeBase, makeCandidate, solve, placeFragile, placePortals, setTile, tileAt };
