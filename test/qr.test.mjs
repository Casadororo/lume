// The square: the encoder against known vectors, and read back by a decoder that shares nothing with it (qr-read.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { FORMATS, decode, drawn } from "./qr-read.mjs";
import { QUIET, codewords, correction, format, matrix, square } from "../src/qr.mjs";

test("the correction and the format are those of the standard", () => {
  assert.deepEqual(correction([0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11], 10), [0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55], "01234567, the example of the annex");
  assert.deepEqual(correction([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23], "HELLO WORLD");
  assert.deepEqual(FORMATS.map((_, m) => format(m).toString(2).padStart(15, "0")), FORMATS);
});
test("every length there is comes back whole from the matrix, in the smallest version that holds it", () => {
  const most = [14, 26, 42, 62, 84, 106], line = "https://my-pc.tail0a1b2c.ts.net:47610/".repeat(4);
  for (let k = 1; k <= 106; k++) { const t = line.slice(0, k), d = decode(matrix(t)); assert.deepEqual([d.text, d.version, d.errors], [t, most.findIndex(x => x >= k) + 1, 0], String(k)); }
  for (const t of ["Conexão à mão", "\0\xff", "ÿÿÿÿÿÿÿÿ", "0".repeat(60)]) assert.equal(decode(matrix(t)).text, t); assert.equal(codewords("a".repeat(107)), null); assert.equal(square("a".repeat(107)), null);
  const m = matrix("https://my-pc.tail0a1b2c.ts.net:47610"); m[15][15] ^= 1; assert.ok(decode(m).errors > 0, "one wrong module is noticed");
});
test("what is drawn is the matrix, with four light modules around it", () => {
  const text = "https://my-pc.tail0a1b2c.ts.net:47610", { n, path } = square(text); assert.equal(QUIET, 4); assert.equal(n, matrix(text).length + 8); assert.deepEqual(drawn(path, n), matrix(text));
});
