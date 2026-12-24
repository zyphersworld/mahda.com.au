// Voice for devices that don't have one: eSpeak NG turns text into sounds, a Piper model speaks them.
// The model is cut in two, so the first half second can play while the rest is still being made.
import * as ort from './ort.wasm.min.mjs';
import { initialize, setVoice, getPhonemes } from './espeak.mjs';

const HOP = 256; // sound samples per frame
const FIRST = 40, CHUNK = 90, PAD = 6; // frames in the first piece, in later ones, and shared with the neighbours
let encoder, decoder, cfg;

async function load({ voice, espeak, enc, dec, wasm }) {
  cfg = voice;
  const at = (f) => new URL(f, import.meta.url).href;
  ort.env.wasm.wasmPaths = { mjs: at('ort-wasm-simd-threaded.mjs') };
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.numThreads = 1;
  // "parallel" skips the planning of shared memory, which takes seconds on a slow laptop and saves little here.
  const make = (model) => ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], executionMode: 'parallel' });
  await Promise.all([
    initialize({ wasm: at('wasm/espeak-ng.wasm'), manifest: cfg.espeak, data: new Blob([espeak]) }).then(() => setVoice(cfg.speak || 'cs')),
    make(enc).then((s) => { encoder = s; return make(dec); }).then((s) => { decoder = s; }),
  ]);
  await speak(cfg.warm || 'Ano.', 1, cfg.rate, () => {}); // warm up
}

const loud = 0.01;
async function speak(text, speed, rate, piece) {
  const ids = [1]; // start mark
  for (const { phonemes, terminator } of getPhonemes(text)) {
    for (const c of (phonemes + (terminator || '')).normalize('NFD')) if (c in cfg.ids) ids.push(0, cfg.ids[c]);
  }
  ids.push(0, 2); // end mark
  const { noise_scale, length_scale, noise_w } = cfg.inference;
  const { z } = await encoder.run({
    input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new ort.Tensor('float32', Float32Array.of(noise_scale, length_scale / speed, noise_w), [3]),
  });
  const [, bands, frames] = z.dims, step = cfg.rate / rate;
  let begun = false, next = 0; // next: the next sample to hand over, counted at the rate of the speakers
  for (let from = 0; from < frames;) {
    let to = Math.min(frames, from + (from ? CHUNK : FIRST));
    if (frames - to < 40) to = frames; // no tiny last piece
    const a = Math.max(0, from - PAD), b = Math.min(frames, to + PAD), part = new Float32Array(bands * (b - a));
    for (let i = 0; i < bands; i++) part.set(z.data.subarray(i * frames + a, i * frames + b), i * (b - a));
    const pcm = (await decoder.run({ z: new ort.Tensor('float32', part, [1, bands, b - a]) })).audio.data;
    let first = from * HOP, last = to * HOP; // leave out the silence before and after the words
    const get = (n) => pcm[Math.min(pcm.length - 1, Math.max(0, n - a * HOP))];
    if (!begun) {
      while (first < last && Math.abs(get(first)) < loud) first++;
      if (first < last) { begun = true; first = Math.max(from * HOP, first - Math.round(cfg.rate * 0.02)); next = Math.ceil(first / step); }
    }
    if (to === frames) { while (last > first && Math.abs(get(last - 1)) < loud) last--; last = Math.min(to * HOP, last + Math.round(cfg.rate * 0.04)); }
    const end = Math.ceil(last / step);
    if (begun && end > next) {
      const out = new Float32Array(end - next);
      for (let i = 0; i < out.length; i++) { // to the rate of the speakers, so that pieces join without a click
        const x = (next + i) * step, n = Math.floor(x), t = x - n, p0 = get(n - 1), p1 = get(n), p2 = get(n + 1), p3 = get(n + 2);
        out[i] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
      }
      next = end;
      piece(out);
    }
    from = to;
  }
}

let chain = Promise.resolve();
self.onmessage = ({ data: { id, load: files, text, speed = 1, rate } }) => {
  chain = chain.then(async () => {
    try {
      if (files) await load(files); else await speak(text, speed, rate, (pcm) => self.postMessage({ id, piece: pcm }, [pcm.buffer]));
      self.postMessage({ id });
    } catch (e) { self.postMessage({ id, error: String(e) }); }
  });
};
