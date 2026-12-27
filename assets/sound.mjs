// The sound of Lume, made here so that it belongs to the app: two soft notes, the second one higher. `npm run sound` writes app/sound.wav.
import fs from "node:fs";
const RATE = 44100, LONG = 1.1, NOTES = [{ at: 0, hz: 783.99, loud: .8, fade: .13 }, { at: .115, hz: 1174.66, loud: 1, fade: .26 }], PARTS = [[1, 1], [2, .22], [3.01, .07]];
const wave = new Float64Array(Math.round(RATE * LONG)); let top = 0;
for (const { at, hz, loud, fade } of NOTES) for (let i = Math.round(at * RATE); i < wave.length; i++) { const t = i / RATE - at, up = Math.min(1, t / .005); for (const [n, share] of PARTS) wave[i] += up * loud * share * Math.exp(-t * n / fade) * Math.sin(2 * Math.PI * hz * n * t); }
for (let i = 0; i < wave.length; i++) { wave[i] *= Math.min(1, (wave.length - i) / (RATE * .05)); top = Math.max(top, Math.abs(wave[i])); }
const out = Buffer.alloc(44 + wave.length * 2); out.write("RIFF", 0); out.writeUInt32LE(out.length - 8, 4); out.write("WAVEfmt ", 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write("data", 36); out.writeUInt32LE(wave.length * 2, 40);
wave.forEach((v, i) => out.writeInt16LE(Math.round(v / top * .55 * 32767), 44 + i * 2)); fs.writeFileSync(new URL("../app/sound.wav", import.meta.url), out); console.log(`app/sound.wav, ${out.length} bytes`);
