// Two-phase Rubik's Cube solver in the style of min2phase, written for
// rubiks-cube-solver-01-run-20261206 (make.fun).
//
// Method: Kociemba's two-phase algorithm on a cubie model (cp/co/ep/eo).
// Phase 1 coordinates are twist, flip and slice; phase 2 coordinates are
// cPerm, ePerm and sPerm. Pruning tables (twistFlip, twistSlice, flipSlice,
// cPermSPerm, ePermSPerm) are built at runtime by breadth-first search.
// Phase 1 solutions are enumerated by increasing total length and phase 2 is
// solved optimally with IDA* for each phase 1 endpoint. The search runs on
// three axes (UD, RL, FB) and on the inverse cube. Work is budgeted purely
// in search nodes, never by the clock, so two runs write identical bytes: a
// fast solution is banked for every cube first, then improvement rounds
// spend larger node budgets. Cubie move data follows the standard
// Kociemba/cubejs conventions (MIT) named in the competition kit.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';

// Cubie indices: corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

const fidx = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fidx('U', 9), fidx('R', 1), fidx('F', 3)], [fidx('U', 7), fidx('F', 1), fidx('L', 3)],
  [fidx('U', 1), fidx('L', 1), fidx('B', 3)], [fidx('U', 3), fidx('B', 1), fidx('R', 3)],
  [fidx('D', 3), fidx('F', 9), fidx('R', 7)], [fidx('D', 1), fidx('L', 9), fidx('F', 7)],
  [fidx('D', 7), fidx('B', 9), fidx('L', 7)], [fidx('D', 9), fidx('R', 9), fidx('B', 7)],
];
const EDGE_FACELET = [
  [fidx('U', 6), fidx('R', 2)], [fidx('U', 8), fidx('F', 2)], [fidx('U', 4), fidx('L', 2)], [fidx('U', 2), fidx('B', 2)],
  [fidx('D', 6), fidx('R', 8)], [fidx('D', 2), fidx('F', 8)], [fidx('D', 4), fidx('L', 8)], [fidx('D', 8), fidx('B', 8)],
  [fidx('F', 6), fidx('R', 4)], [fidx('F', 4), fidx('L', 6)], [fidx('B', 6), fidx('L', 4)], [fidx('B', 4), fidx('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function solvedCubie() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCubie(c) { return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() }; }
function isSolvedCubie(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
function applyFace(c, face) {
  const m = BASIC[face];
  const cp = new Array(8); const co = new Array(8);
  for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = c.cp[from]; co[to] = (c.co[from] + m.co[to]) % 3; }
  const ep = new Array(12); const eo = new Array(12);
  for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = c.ep[from]; eo[to] = (c.eo[from] + m.eo[to]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
  return c;
}
function applyMove(c, m) {
  const face = (m / 3) | 0;
  for (let k = 0; k <= m % 3; k++) applyFace(c, face);
  return c;
}
function applyMoves(c, moves) { for (const m of moves) applyMove(c, m); return c; }

function parseFacelets(s) {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCubie();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]]; const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

function inverseCubie(c) {
  const inv = solvedCubie();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}
function invertMoves(moves) {
  const out = [];
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i]; const face = (m / 3) | 0; const p = m % 3;
    out.push(face * 3 + (p === 1 ? 1 : 2 - p));
  }
  return out;
}

// Whole-cube rotations, used to solve on the RL and FB axes. Each facelet gets
// 3D coordinates (x toward R, y toward U, z toward F); a rotation permutes the
// facelets, then colours are renamed so the centres match the standard cube.
function faceletGeom(i) {
  const face = (i / 9) | 0; const r = ((i % 9) / 3) | 0; const c = i % 3;
  if (face === 0) return { p: [c - 1, 1, r - 1], n: [0, 1, 0] };
  if (face === 3) return { p: [c - 1, -1, 1 - r], n: [0, -1, 0] };
  if (face === 2) return { p: [c - 1, 1 - r, 1], n: [0, 0, 1] };
  if (face === 5) return { p: [1 - c, 1 - r, -1], n: [0, 0, -1] };
  if (face === 1) return { p: [1, 1 - r, 1 - c], n: [1, 0, 0] };
  return { p: [-1, 1 - r, c - 1], n: [-1, 0, 0] };
}
const GEOM = [];
const GEOM_INDEX = new Map();
for (let i = 0; i < 54; i++) { const g = faceletGeom(i); GEOM.push(g); GEOM_INDEX.set(g.p.join(',') + '|' + g.n.join(','), i); }
const FACE_NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
function makeRotation(rot) {
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    const p = rot(GEOM[i].p); const n = rot(GEOM[i].n);
    perm[GEOM_INDEX.get(p.join(',') + '|' + n.join(','))] = i;
  }
  const faceMap = new Array(6);
  for (let f = 0; f < 6; f++) {
    const n = rot(FACE_NORMAL[f]);
    faceMap[FACE_NORMAL.findIndex((v) => v[0] === n[0] && v[1] === n[1] && v[2] === n[2])] = f;
  }
  return { perm, faceMap };
}
const ROTATIONS = [
  null,
  makeRotation(([x, y, z]) => [y, -x, z]),
  makeRotation(([x, y, z]) => [x, z, -y]),
];
function rotateFacelets(s, rot) {
  const out = new Array(54);
  for (let j = 0; j < 54; j++) out[j] = s[rot.perm[j]];
  const rename = {};
  for (let f = 0; f < 6; f++) rename[out[9 * f + 4]] = FACES[f];
  return out.map((ch) => rename[ch]).join('');
}
function unrotateMoves(moves, rot) {
  return moves.map((m) => rot.faceMap[(m / 3) | 0] * 3 + (m % 3));
}

// Coordinates.
const CNK = [];
for (let n = 0; n <= 12; n++) { CNK.push(new Array(13).fill(0)); for (let k = 0; k <= n; k++) CNK[n][k] = k === 0 || k === n ? 1 : CNK[n - 1][k - 1] + CNK[n - 1][k]; }
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function twistOf(co) { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + co[i]; return v; }
function flipOf(eo) { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + eo[i]; return v; }
function sliceOf(ep) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  const rank = CNK[pos[0]][1] + CNK[pos[1]][2] + CNK[pos[2]][3] + CNK[pos[3]][4];
  return 494 - rank;
}
function permRank(arr, n, offset) {
  let rank = 0;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (arr[j] < arr[i]) cnt++;
    rank += cnt * FACT[n - 1 - i];
  }
  return rank;
}
function permUnrank(rank, n, offset, out) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(offset + i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = (rank / f) | 0;
    rank -= k * f;
    out[i] = avail[k];
    avail.splice(k, 1);
  }
  return out;
}
const cPermOf = (cp) => permRank(cp, 8, 0);
const ePermOf = (ep) => permRank(ep, 8, 0);
const sPermOf = (ep) => permRank(ep.slice(8), 4, 8);

function setTwist(t) {
  const co = new Array(8); let parity = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; t = (t / 3) | 0; parity += co[i]; }
  co[7] = (3 - (parity % 3)) % 3;
  return co;
}
function setFlip(fl) {
  const eo = new Array(12); let parity = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = fl % 2; fl = (fl / 2) | 0; parity += eo[i]; }
  eo[11] = (2 - (parity % 2)) % 2;
  return eo;
}
function setSlice(s) {
  let rank = 494 - s;
  const pos = new Array(4);
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (CNK[p + 1][k] <= rank) p++;
    pos[k - 1] = p;
    rank -= CNK[p][k];
  }
  const ep = new Array(12).fill(-1);
  for (let k = 0; k < 4; k++) ep[pos[k]] = 8 + k;
  let next = 0;
  for (let i = 0; i < 12; i++) if (ep[i] < 0) ep[i] = next++;
  return ep;
}

// Move and pruning tables.
const N_TWIST = 2187; const N_FLIP = 2048; const N_SLICE = 495; const N_PERM = 40320; const N_SPERM = 24;
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN2 = new Uint8Array(18);
for (const m of MOVES2) IN2[m] = 1;
const NEXT1 = [];
const NEXT2 = [];
for (let last = 0; last < 7; last++) {
  const a = []; const b = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) a.push(face * 3 + p);
  }
  for (const m of MOVES2) { const face = (m / 3) | 0; if (last === 6 || (face !== last && face !== last - 3)) b.push(m); }
  NEXT1.push(a); NEXT2.push(b);
}

let twistMove; let flipMove; let sliceMove; let cPermMove; let ePermMove; let sPermMove;
let MOVE_EP;
let twistFlipPrune; let twistSlicePrune; let flipSlicePrune; let cPermSPermPrune; let ePermSPermPrune;

function bfsPair(sizeA, sizeB, moveA, moveB, moves) {
  const size = sizeA * sizeB;
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  dist[0] = 0; queue[0] = 0;
  let head = 0; let tail = 1;
  while (head < tail) {
    const i = queue[head++];
    const a = (i / sizeB) | 0;
    const b = i - a * sizeB;
    const d = dist[i] + 1;
    const aBase = a * 18;
    const bBase = b * 18;
    for (const m of moves) {
      const j = moveA[aBase + m] * sizeB + moveB[bBase + m];
      if (dist[j] === 255) { dist[j] = d; queue[tail++] = j; }
    }
  }
  return dist;
}

function buildTables() {
  twistMove = new Int32Array(N_TWIST * 18);
  for (let t = 0; t < N_TWIST; t++) {
    for (let face = 0; face < 6; face++) {
      let co = setTwist(t);
      for (let k = 0; k < 3; k++) {
        const m = BASIC[face]; const nco = new Array(8);
        for (let to = 0; to < 8; to++) nco[to] = (co[m.cp[to]] + m.co[to]) % 3;
        co = nco;
        twistMove[t * 18 + face * 3 + k] = twistOf(co);
      }
    }
  }
  flipMove = new Int32Array(N_FLIP * 18);
  for (let fl = 0; fl < N_FLIP; fl++) {
    for (let face = 0; face < 6; face++) {
      let eo = setFlip(fl);
      for (let k = 0; k < 3; k++) {
        const m = BASIC[face]; const neo = new Array(12);
        for (let to = 0; to < 12; to++) neo[to] = (eo[m.ep[to]] + m.eo[to]) % 2;
        eo = neo;
        flipMove[fl * 18 + face * 3 + k] = flipOf(eo);
      }
    }
  }
  sliceMove = new Int32Array(N_SLICE * 18);
  for (let s = 0; s < N_SLICE; s++) {
    for (let face = 0; face < 6; face++) {
      let ep = setSlice(s);
      for (let k = 0; k < 3; k++) {
        const m = BASIC[face]; const nep = new Array(12);
        for (let to = 0; to < 12; to++) nep[to] = ep[m.ep[to]];
        ep = nep;
        sliceMove[s * 18 + face * 3 + k] = sliceOf(ep);
      }
    }
  }
  const moveCp = [];
  const moveEp = [];
  for (let mv = 0; mv < 18; mv++) {
    const holder = solvedCubie();
    applyMove(holder, mv);
    moveCp.push(holder.cp);
    moveEp.push(holder.ep);
  }
  MOVE_EP = moveEp;
  cPermMove = new Int32Array(N_PERM * 18);
  const ncp = new Array(8);
  for (let p = 0; p < N_PERM; p++) {
    const cp = permUnrank(p, 8, 0, new Array(8));
    for (let mv = 0; mv < 18; mv++) {
      const mp = moveCp[mv];
      for (let to = 0; to < 8; to++) ncp[to] = cp[mp[to]];
      cPermMove[p * 18 + mv] = cPermOf(ncp);
    }
  }
  ePermMove = new Int32Array(N_PERM * 18);
  const nep = new Array(12);
  for (let p = 0; p < N_PERM; p++) {
    const base = permUnrank(p, 8, 0, new Array(8));
    const ep = base.concat([8, 9, 10, 11]);
    for (const mv of MOVES2) {
      const mp = moveEp[mv];
      for (let to = 0; to < 12; to++) nep[to] = ep[mp[to]];
      ePermMove[p * 18 + mv] = ePermOf(nep);
    }
  }
  sPermMove = new Int32Array(N_SPERM * 18);
  for (let p = 0; p < N_SPERM; p++) {
    const base = permUnrank(p, 4, 8, new Array(4));
    const ep = [0, 1, 2, 3, 4, 5, 6, 7].concat(base);
    for (const mv of MOVES2) {
      const mp = moveEp[mv];
      for (let to = 0; to < 12; to++) nep[to] = ep[mp[to]];
      sPermMove[p * 18 + mv] = sPermOf(nep);
    }
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  twistFlipPrune = bfsPair(N_TWIST, N_FLIP, twistMove, flipMove, all);
  twistSlicePrune = bfsPair(N_TWIST, N_SLICE, twistMove, sliceMove, all);
  flipSlicePrune = bfsPair(N_FLIP, N_SLICE, flipMove, sliceMove, all);
  cPermSPermPrune = bfsPair(N_PERM, N_SPERM, cPermMove, sPermMove, MOVES2);
  ePermSPermPrune = bfsPair(N_PERM, N_SPERM, ePermMove, sPermMove, MOVES2);
}

function lb1(twist, flip, slice) {
  const a = twistFlipPrune[twist * N_FLIP + flip];
  const b = twistSlicePrune[twist * N_SLICE + slice];
  const c = flipSlicePrune[flip * N_SLICE + slice];
  return a > b ? (a > c ? a : c) : (b > c ? b : c);
}
function lb2(cPerm, ePerm, sPerm) {
  const a = cPermSPermPrune[cPerm * N_SPERM + sPerm];
  const b = ePermSPermPrune[ePerm * N_SPERM + sPerm];
  return a > b ? a : b;
}

// Search. nodes counts recursive calls; nodeLimit is the work budget. No
// clock is read anywhere: budgets are node counts only, so the output bytes
// are identical on every execution.
let nodes = 0;
let nodeLimit = Infinity;
let aborted = false;
const path = new Int8Array(64);
let phase2Memo = new Map();

function phase2IDA(depth, togo, cPerm, ePerm, sPerm, lastFace) {
  if (++nodes > nodeLimit) { aborted = true; return false; }
  const lb = lb2(cPerm, ePerm, sPerm);
  if (lb > togo) return false;
  if (togo === 0) return lb === 0;
  const next = NEXT2[lastFace];
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    const nc = cPermMove[cPerm * 18 + m];
    const ne = ePermMove[ePerm * 18 + m];
    const ns = sPermMove[sPerm * 18 + m];
    path[depth] = m;
    if (phase2IDA(depth + 1, togo - 1, nc, ne, ns, (m / 3) | 0)) return true;
    if (aborted) return false;
  }
  return false;
}

// Memo values: exact optimum d stored as d + 1; a proven lower bound b stored as -b.
function phase2Optimal(depth, cPerm, ePerm, sPerm, lastFace, maxD2) {
  const key = ((cPerm * N_PERM + ePerm) * N_SPERM + sPerm) * 7 + lastFace;
  const known = phase2Memo.get(key);
  let start = lb2(cPerm, ePerm, sPerm);
  if (known !== undefined) {
    if (known > 0) {
      const exact = known - 1;
      if (exact > maxD2) return -1;
      return phase2IDA(depth, exact, cPerm, ePerm, sPerm, lastFace) ? exact : -1;
    }
    if (-known > maxD2) return -1;
    if (-known > start) start = -known;
  }
  for (let d2 = start; d2 <= maxD2; d2++) {
    if (phase2IDA(depth, d2, cPerm, ePerm, sPerm, lastFace)) {
      phase2Memo.set(key, d2 + 1);
      return d2;
    }
    if (aborted) return -1;
  }
  phase2Memo.set(key, -(maxD2 + 1));
  return -1;
}

const epBufA = new Array(12);
const epBufB = new Array(12);
function phase2CoordsAt(cubie0, cPerm0, d1) {
  let cp = cPerm0;
  for (let i = 0; i < 12; i++) epBufA[i] = cubie0.ep[i];
  let src = epBufA;
  let dst = epBufB;
  for (let i = 0; i < d1; i++) {
    const m = path[i];
    cp = cPermMove[cp * 18 + m];
    const mp = MOVE_EP[m];
    for (let to = 0; to < 12; to++) dst[to] = src[mp[to]];
    const tmp = src; src = dst; dst = tmp;
  }
  return [cp, ePermOf(src), sPermOf(src)];
}

// One pass over phase 1 endpoints by increasing phase 1 depth. Every endpoint
// gets an optimal phase 2 (IDA*), and the best total length tightens as
// shorter solutions appear, so the pass keeps the shortest total it has seen
// rather than stopping at the first solution. It ends when every phase 1
// depth below the best total has been enumerated (the best is then optimal
// for this view) or when the node budget runs out.
function solveView(cubie, budget, stopAtFirst = false, memo = null) {
  const twist0 = twistOf(cubie.co);
  const flip0 = flipOf(cubie.eo);
  const slice0 = sliceOf(cubie.ep);
  const cPerm0 = cPermOf(cubie.cp);
  phase2Memo = memo ?? new Map();
  nodes = 0;
  nodeLimit = budget;
  aborted = false;
  let best = null;
  let bestLen = 23;
  const lb10 = lb1(twist0, flip0, slice0);
  function dfs(depth, d1, twist, flip, slice, lastFace) {
    if (aborted) return;
    if (stopAtFirst && best) return;
    if (++nodes > nodeLimit) { aborted = true; return; }
    const lb = lb1(twist, flip, slice);
    if (depth + lb > d1) return;
    if (depth + lb >= bestLen) return;
    if (depth === d1) {
      if (lb !== 0) return;
      if (d1 > 0 && IN2[path[d1 - 1]]) return;
      const [cp, ep, sp] = phase2CoordsAt(cubie, cPerm0, d1);
      if (d1 + lb2(cp, ep, sp) >= bestLen) return;
      const d2 = phase2Optimal(d1, cp, ep, sp, lastFace, bestLen - 1 - d1);
      if (d2 >= 0) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
      }
      return;
    }
    const next = NEXT1[lastFace];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      dfs(depth + 1, d1, twistMove[twist * 18 + m], flipMove[flip * 18 + m], sliceMove[slice * 18 + m], (m / 3) | 0);
      if (aborted) return;
    }
  }
  for (let d1 = lb10; d1 < bestLen && !aborted && !(stopAtFirst && best); d1++) dfs(0, d1, twist0, flip0, slice0, 6);
  if (!best) return null;
  return { moves: best, nodes, proven: !aborted && !stopAtFirst };
}

function viewCubies(facelets) {
  const views = [];
  for (let r = 0; r < 3; r++) {
    const s = r === 0 ? facelets : rotateFacelets(facelets, ROTATIONS[r]);
    const c = parseFacelets(s);
    views.push({ cubie: c, map: (mv) => (r === 0 ? mv : unrotateMoves(mv, ROTATIONS[r])) });
    views.push({ cubie: inverseCubie(c), map: (mv) => { const back = invertMoves(mv); return r === 0 ? back : unrotateMoves(back, ROTATIONS[r]); } });
  }
  return views;
}

function verified(original, moves) {
  return isSolvedCubie(applyMoves(cloneCubie(original), moves));
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

function solveCube(facelets) {
  const original = parseFacelets(facelets);
  if (original === null) return [];
  if (isSolvedCubie(original)) return [];
  const views = viewCubies(facelets);
  const viewMemos = views.map(() => new Map());
  const bank = [];
  let best = null;
  let pool = CUBE_POOL;
  for (let v = 0; v < views.length; v++) {
    if (pool <= 0) break;
    const res = solveView(views[v].cubie, Math.min(BANK_BUDGET, pool), true, viewMemos[v]);
    if (res) pool -= res.nodes;
    if (!res) continue;
    const mapped = views[v].map(res.moves);
    if (!verified(original, mapped)) continue;
    bank.push({ v, len: mapped.length, proven: false });
    if (!best || mapped.length < best.length) best = mapped;
  }
  if (!best) {
    const res = solveView(original, 50000000, true);
    return res ? res.moves : [];
  }
  bank.sort((a, b) => a.len - b.len || a.v - b.v);
  for (const budget of ROUND_BUDGETS) {
    for (const entry of bank) {
      if (entry.proven || pool <= 0) continue;
      const res = solveView(views[entry.v].cubie, Math.min(budget, pool), false, viewMemos[entry.v]);
      if (res) pool -= res.nodes;
      if (!res) continue;
      const mapped = views[entry.v].map(res.moves);
      if (verified(original, mapped) && mapped.length < best.length) best = mapped;
      entry.len = Math.min(entry.len, mapped.length);
      entry.proven = res.proven;
    }
  }
  return best;
}

const BANK_BUDGET = 600000;
const ROUND_BUDGETS = [3000000, 8000000, 16000000, 28000000];
const CUBE_POOL = 50000000;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
buildTables();
const ids = readdirSync(I).sort();
for (const id of ids) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const moves = solveCube(facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
