// A QR code (ISO/IEC 18004) for a short text: byte mode, level M, versions 1 to 6. That is up to 106 bytes, enough for the address of a PC.
// square(text) -> { n, path }: n modules on each side with the quiet zone, and one SVG path for the dark ones, one unit each. null: too long.
// It is drawn dark on white in both themes: some cameras do not read a light one on dark.
export const QUIET = 4;
// for each version: bytes of data in a block, blocks, bytes of correction in a block
const SIZES = [[16, 1, 10], [28, 1, 16], [44, 1, 26], [32, 2, 18], [43, 2, 24], [27, 4, 16]];

// ---- the field of 256 numbers, and the correction ----
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
export function correction(data, count) {
  let by = [1]; for (let i = 0; i < count; i++) by = [...by, 0].map((v, k) => v ^ times(by[k - 1] ?? 0, EXP[i])); // (x - 2^0)(x - 2^1)..., the highest power first
  const rest = [...data, ...Array(count).fill(0)]; for (let i = 0; i < data.length; i++) { const f = rest[i]; for (let k = 0; k < by.length; k++) rest[i + k] ^= times(by[k], f); }
  return rest.slice(data.length);
}

// ---- the bytes, in the order in which they are laid ----
export function codewords(text) {
  const bytes = [...new TextEncoder().encode(text)], version = SIZES.findIndex(([size, blocks]) => bytes.length + 2 <= size * blocks) + 1; if (!version) return null;
  const [size, blocks, more] = SIZES[version - 1], room = size * blocks, bits = [4, bytes.length].map((v, i) => v.toString(2).padStart(i ? 8 : 4, "0")).join("") + bytes.map(b => b.toString(2).padStart(8, "0")).join("") + "0000";
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2)); for (let i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec);
  const parts = Array.from({ length: blocks }, (_, b) => data.slice(b * size, (b + 1) * size)), ends = parts.map(p => correction(p, more)), woven = (l, n) => Array.from({ length: n }, (_, i) => l.map(p => p[i])).flat();
  return { version, bytes: [...woven(parts, size), ...woven(ends, more)] };
}

// ---- the matrix ----
const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (_r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2];
// Fifteen bits: level M (00), the mask, and ten bits of correction, turned over by a fixed pattern.
export function format(mask) { let v = mask << 10; for (let i = 14; i >= 10; i--) if (v >> i & 1) v ^= 0x537 << (i - 10); return (mask << 10 | v) ^ 0x5412; }

export function matrix(text) {
  const all = codewords(text); if (!all) return null; const { version, bytes } = all, n = 17 + 4 * version, set = Array.from({ length: n }, () => Array(n).fill(null)), put = (r, c, v) => { if (r >= 0 && c >= 0 && r < n && c < n) set[r][c] = v ? 1 : 0; };
  for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); put(r + y, c + x, d !== 2 && d !== 4); } // the three large eyes, with their light edge
  if (version > 1) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) put(n - 7 + y, n - 7 + x, Math.max(Math.abs(x), Math.abs(y)) !== 1); // the small one
  for (let i = 8; i < n - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  const says = (to, bits) => { for (let i = 0; i < 15; i++) { const v = bits >> i & 1; // bit 0 is the last one
    if (i < 8) to(8, n - 1 - i, v); else to(n - 15 + i, 8, v); if (i < 6) to(i, 8, v); else if (i < 8) to(i + 1, 8, v); else to(8, i === 8 ? 7 : 14 - i, v); } to(n - 8, 8, 1); };
  says(put, 0); const fixed = set.map(r => r.map(v => v !== null)), bits = bytes.flatMap(b => [7, 6, 5, 4, 3, 2, 1, 0].map(i => b >> i & 1)); let at = 0;
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const x of [c, c - 1]) if (!fixed[r][x]) set[r][x] = bits[at++] ?? 0; } }
  let best = null; for (let m = 0; m < 8; m++) { const one = set.map((row, r) => row.map((v, c) => (fixed[r][c] || MASKS[m](r, c) ? v : v ^ 1))); says((r, c, v) => { one[r][c] = v; }, format(m)); const bad = penalty(one); if (!best || bad < best.bad) best = { bad, one }; }
  return best.one;
}
// How hard it is to read: long runs, blocks, what looks like an eye, and too much of one colour.
function penalty(m) {
  const n = m.length, lines = [...m, ...m.map((_, c) => m.map(r => r[c]))].map(l => l.join("")); let bad = 0;
  for (const l of lines) { for (const [run] of l.matchAll(/0{5,}|1{5,}/g)) bad += run.length - 2; for (let i = 0; i + 11 <= n; i++) if (["10111010000", "00001011101"].includes(l.slice(i, i + 11))) bad += 40; }
  for (let r = 1; r < n; r++) for (let c = 1; c < n; c++) if (m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) bad += 3;
  return bad + 10 * Math.floor(Math.abs(m.flat().reduce((a, b) => a + b, 0) / (n * n) - .5) * 20);
}

export function square(text) {
  const m = matrix(text); if (!m) return null; let path = "";
  m.forEach((row, r) => { for (const { 0: run, index } of row.join("").matchAll(/1+/g)) path += `M${index + QUIET} ${r + QUIET}h${run.length}v1h-${run.length}z`; });
  return { n: m.length + 2 * QUIET, path };
}
