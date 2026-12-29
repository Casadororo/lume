// Reads a QR code from its matrix (rows of 0 and 1, without the quiet zone) back to its text. For tests only, and it shares nothing with src/qr.mjs: the format
// is looked up in the printed table of the standard, and the correction is checked by syndromes, multiplied out bit by bit. Level M, versions 1 to 6, bytes.
import assert from "node:assert/strict";

// ISO/IEC 18004, table of the format bits: level M, masks 0 to 7
export const FORMATS = ["101010000010010", "101000100100101", "101111001111100", "101101101001011", "100010111111001", "100000011001110", "100111110010111", "100101010100000"];

const mul = (a, b) => { let r = 0; for (let i = 0; i < 8; i++) { if (b & 1) r ^= a; b >>= 1; a = a & 128 ? (a << 1 & 255) ^ 0x1d : a << 1; } return r; };
const syndromes = (block, count) => { const out = []; let x = 1; for (let i = 0; i < count; i++) { let v = 0; for (const b of block) v = mul(v, x) ^ b; out.push(v); x = mul(x, 2); } return out; };
const LAID = { 1: [16, 1, 10], 2: [28, 1, 16], 3: [44, 1, 26], 4: [32, 2, 18], 5: [43, 2, 24], 6: [27, 4, 16] };
const DARK = { 0: (i, j) => (i + j) % 2 === 0, 1: i => i % 2 === 0, 2: (i, j) => j % 3 === 0, 3: (i, j) => (i + j) % 3 === 0, 4: (i, j) => ((i >> 1) + Math.floor(j / 3)) % 2 === 0, 5: (i, j) => i * j % 2 + i * j % 3 === 0, 6: (i, j) => (i * j % 2 + i * j % 3) % 2 === 0, 7: (i, j) => ((i + j) % 2 + i * j % 3) % 2 === 0 };

export function decode(m) {
  const n = m.length, version = (n - 17) / 4, at = (r, c) => m[r][c]; assert.ok(LAID[version]);
  const one = "1111111,1000001,1011101,1011101,1011101,1000001,1111111".split(","); // the three eyes, and light around them
  for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) { one.forEach((l, i) => assert.equal(m[r + i].slice(c, c + 7).join(""), l)); }
  for (let i = 0; i < 8; i++) for (const [r, c] of [[7, i], [i, 7], [7, n - 1 - i], [i, n - 8], [n - 8, i], [n - 1 - i, 7]]) assert.equal(at(r, c), 0);
  for (let i = 8; i < n - 8; i++) { assert.equal(at(6, i), 1 - i % 2); assert.equal(at(i, 6), 1 - i % 2); } assert.equal(at(4 * version + 9, 8), 1);
  // the format stands there twice, from its first bit on
  const a = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]].map(([r, c]) => at(r, c)).join("");
  const b = [...Array.from({ length: 7 }, (_, i) => at(n - 1 - i, 8)), ...Array.from({ length: 8 }, (_, i) => at(8, n - 8 + i))].join(""); assert.equal(a, b); const mask = FORMATS.indexOf(a); assert.ok(mask >= 0, "level M");
  const fixed = (r, c) => r === 6 || c === 6 || (r < 9 && c < 9) || (r < 9 && c >= n - 8) || (r >= n - 8 && c < 9) || (version > 1 && Math.abs(r - (n - 7)) < 3 && Math.abs(c - (n - 7)) < 3);
  const bits = []; let right = n - 1, r = n - 1, way = -1; while (right > 0) { for (const c of [right, right - 1]) if (!fixed(r, c)) bits.push(at(r, c) ^ (DARK[mask](r, c) ? 1 : 0)); r += way; if (r < 0 || r === n) { way = -way; r += way; right -= 2; if (right === 6) right = 5; } }
  const [size, blocks, more] = LAID[version], all = Array.from({ length: (size + more) * blocks }, (_, i) => Number(`0b${bits.slice(i * 8, i * 8 + 8).join("")}`)); assert.ok(bits.slice(all.length * 8).every(x => x === 0)); assert.equal(bits.length - all.length * 8, version > 1 ? 7 : 0);
  const parts = Array.from({ length: blocks }, (_, k) => all.filter((_x, i) => i % blocks === k)); const errors = parts.flatMap(p => syndromes(p, more)).filter(Boolean).length; // every block of these versions is as long as the others, so they are simply dealt out in turn
  let stream = parts.flatMap(p => p.slice(0, size)).map(x => x.toString(2).padStart(8, "0")).join(""); const take = k => { const v = parseInt(stream.slice(0, k), 2); stream = stream.slice(k); return v; };
  assert.equal(take(4), 4, "bytes"); const length = take(8); return { version, mask, errors, text: new TextDecoder().decode(Uint8Array.from({ length }, () => take(8))) };
}
// The matrix as it is drawn: the path of the dark modules, in an SVG of n by n with four light ones around.
export function drawn(path, n) {
  const m = Array.from({ length: n }, () => Array(n).fill(0)); let left = path; for (const [all, x, y, w, back] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) { assert.equal(w, back); left = left.replace(all, ""); for (let i = 0; i < +w; i++) m[+y][+x + i]++; }
  assert.equal(left, ""); assert.ok(m.every((row, r) => row.every((v, c) => v < 2 && (v === 0 || (r > 3 && c > 3 && r < n - 4 && c < n - 4)))), "a quiet edge of four"); return m.slice(4, -4).map(r => r.slice(4, -4));
}
