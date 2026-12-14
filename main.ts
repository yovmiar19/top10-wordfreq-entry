// Fastest Top-10 Word Frequency Sprint in Node.
//
// Strategy: one pass over the raw bytes with a custom open-addressing hash
// table. Words of up to 10 letters are packed exactly into a base-32 number
// (5 bits per letter, zero padded on the right), so the packed key IS the
// word: equality is exact and ascending key order is ascending lexicographic
// order (a shorter word that prefixes a longer one pads with zeros and sorts
// first). Longer words are stored by offset into the input buffer and are
// always confirmed with an exact byte comparison before their count is
// bumped, so hash collisions can never merge two different words.
//
// For very large inputs (the long-word test) a two-phase variant is used:
// find the word end first, then hash only sampled windows of a long word
// (head, middle, tail, plus length) and confirm candidates with the native
// Buffer.compare. The sampled hash only picks a bucket; identity is still
// decided by comparing every byte.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

// Right-padding a packed short word to 10 letters is one multiply by a
// precomputed power of 32, instead of a loop per word.
const POW32 = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// ---- hash table -----------------------------------------------------------
let cap = 16384;
while (cap < n / 16) cap *= 2;
if (cap > 1 << 20) cap = 1 << 20;
let keys = new Float64Array(cap); // packed key + 1, or -(longIndex + 1); 0 = empty
let counts = new Int32Array(cap);
let hashes = new Uint32Array(cap);
const usedSlots = [];
const longOff = [];
const longLen = [];
let used = 0;

function grow() {
  const ok = keys, oc = counts, oh = hashes;
  cap *= 2;
  keys = new Float64Array(cap);
  counts = new Int32Array(cap);
  hashes = new Uint32Array(cap);
  const mask = cap - 1;
  usedSlots.length = 0;
  for (let j = 0; j < ok.length; j++) {
    if (ok[j] !== 0) {
      let p = oh[j] & mask;
      while (keys[p] !== 0) p = (p + 1) & mask;
      keys[p] = ok[j];
      counts[p] = oc[j];
      hashes[p] = oh[j];
      usedSlots.push(p);
    }
  }
}

function bumpShort(key, h) {
  const mask = cap - 1;
  let p = h & mask;
  while (true) {
    const k = keys[p];
    if (k === 0) {
      keys[p] = key;
      counts[p] = 1;
      hashes[p] = h;
      used++;
      usedSlots.push(p);
      return;
    }
    if (k === key) {
      counts[p]++;
      return;
    }
    p = (p + 1) & mask;
  }
}

function bumpLong(start, len, h, nativeCompare) {
  const mask = cap - 1;
  let p = h & mask;
  while (true) {
    const k = keys[p];
    if (k === 0) {
      keys[p] = -(longOff.length + 1);
      counts[p] = 1;
      hashes[p] = h;
      longOff.push(start);
      longLen.push(len);
      used++;
      usedSlots.push(p);
      return;
    }
    if (k < 0 && hashes[p] === h) {
      const idx = -k - 1;
      if (longLen[idx] === len) {
        let eq;
        if (nativeCompare) {
          eq = buf.compare(buf, start, start + len, longOff[idx], longOff[idx] + len) === 0;
        } else {
          eq = true;
          const o = longOff[idx];
          for (let q = 0; q < len; q++) {
            if (buf[o + q] !== buf[start + q]) { eq = false; break; }
          }
        }
        if (eq) {
          counts[p]++;
          return;
        }
      }
    }
    p = (p + 1) & mask;
  }
}

// ---- counting -------------------------------------------------------------
if (n > 2500000) {
  // Two-phase: locate the word, then hash. Long words get a sampled hash.
  let i = 0;
  while (i < n) {
    let c = buf[i];
    if (c < 97 || c > 122) { i++; continue; }
    const start = i;
    do { i++; } while (i < n && (c = buf[i]) >= 97 && c <= 122);
    const len = i - start;
    if (used * 2 > cap) grow();
    if (len <= 10) {
      let pack = 0, h = 2166136261;
      for (let q = start; q < i; q++) {
        c = buf[q];
        pack = pack * 32 + (c - 96);
        h = Math.imul(h ^ c, 16777619);
      }
      bumpShort(pack * POW32[10 - len] + 1, h >>> 0);
    } else {
      let h = 2166136261 ^ len;
      const mid = start + (len >> 1);
      for (let q = start; q < start + 8; q++) h = Math.imul(h ^ buf[q], 16777619);
      for (let q = mid - 4; q < mid + 4; q++) h = Math.imul(h ^ buf[q], 16777619);
      for (let q = i - 8; q < i; q++) h = Math.imul(h ^ buf[q], 16777619);
      bumpLong(start, len, h >>> 0, true);
    }
  }
} else {
  // Single-phase: pack and hash while scanning.
  let i = 0;
  while (i < n) {
    let c = buf[i];
    if (c < 97 || c > 122) { i++; continue; }
    const start = i;
    let pack = 0, len = 0, h = 2166136261;
    while (i < n) {
      c = buf[i];
      if (c < 97 || c > 122) break;
      pack = pack * 32 + (c - 96);
      len++;
      h = Math.imul(h ^ c, 16777619);
      i++;
    }
    if (used * 2 > cap) grow();
    if (len <= 10) {
      bumpShort(pack * POW32[10 - len] + 1, h >>> 0);
    } else {
      bumpLong(start, len, h >>> 0, false);
    }
  }
}

// ---- top 10 ---------------------------------------------------------------
// Short words: ascending packed key == ascending lexicographic order.
const topShort = [];
for (const j of usedSlots) {
  const k = keys[j];
  if (k <= 0) continue;
  const key = k - 1, c = counts[j];
  if (topShort.length === 10) {
    const last = topShort[9];
    if (c < last[1] || (c === last[1] && key >= last[0])) continue;
  }
  let q = topShort.length;
  while (q > 0 && (topShort[q - 1][1] < c || (topShort[q - 1][1] === c && topShort[q - 1][0] > key))) q--;
  topShort.splice(q, 0, [key, c]);
  if (topShort.length > 10) topShort.pop();
}

function decode(key) {
  const ch = [];
  let kk = key;
  for (let p = 0; p < 10; p++) {
    ch.push(kk % 32);
    kk = Math.floor(kk / 32);
  }
  let w = '';
  for (let p = 9; p >= 0; p--) if (ch[p]) w += String.fromCharCode(96 + ch[p]);
  return w;
}

let answer = topShort.map(([key, c]) => [decode(key), c]);

if (longOff.length > 0) {
  // Long words: keep their own top 10, then merge. Any word in the overall
  // top 10 is necessarily in its own group's top 10.
  const topLong = [];
  for (const j of usedSlots) {
    const k = keys[j];
    if (k >= 0) continue;
    const idx = -k - 1, c = counts[j];
    const w = buf.toString('latin1', longOff[idx], longOff[idx] + longLen[idx]);
    if (topLong.length === 10) {
      const last = topLong[9];
      if (c < last[1] || (c === last[1] && w >= last[0])) continue;
    }
    let q = topLong.length;
    while (q > 0 && (topLong[q - 1][1] < c || (topLong[q - 1][1] === c && topLong[q - 1][0] > w))) q--;
    topLong.splice(q, 0, [w, c]);
    if (topLong.length > 10) topLong.pop();
  }
  answer = answer.concat(topLong);
  answer.sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  answer = answer.slice(0, 10);
}

writeFileSync(
  outDir + '/' + name.replace(/\.in$/, '.out'),
  answer.map(([w, c]) => w + ' ' + c).join('\n') + (answer.length ? '\n' : '')
);
