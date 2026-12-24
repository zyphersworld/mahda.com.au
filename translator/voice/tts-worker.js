// Voice for devices that don't have one: eSpeak NG turns text into sounds, a Piper model speaks them.
import * as ort from './ort.wasm.min.mjs';
import { initialize, setVoice, getPhonemes } from './espeak.mjs';

let session, cfg;

async function load({ model, voice, espeak }) {
  cfg = voice;
  const at = (f) => new URL(f, import.meta.url).href;
  ort.env.wasm.wasmPaths = { mjs: at('ort-wasm-simd-threaded.mjs'), wasm: at('ort-wasm-simd-threaded.wasm') };
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  await initialize({ wasm: at('wasm/espeak-ng.wasm'), manifest: cfg.espeak, data: new Blob([espeak]) });
  await setVoice(cfg.speak || 'cs');
  session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  await speak('Ano.'); // warm up
}

async function speak(text) {
  const ids = [1]; // start mark
  for (const { phonemes, terminator } of getPhonemes(text)) {
    for (const c of (phonemes + (terminator || '')).normalize('NFD')) if (c in cfg.ids) ids.push(0, cfg.ids[c]);
  }
  ids.push(0, 2); // end mark
  const { noise_scale, length_scale, noise_w } = cfg.inference;
  const out = await session.run({
    input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new ort.Tensor('float32', Float32Array.of(noise_scale, length_scale, noise_w), [3]),
  });
  return { pcm: Object.values(out)[0].data, rate: cfg.rate };
}

let chain = Promise.resolve(), newest = 0;
self.onmessage = ({ data: { id, load: files, text, draft } }) => {
  newest = id;
  chain = chain.then(async () => {
    try {
      await new Promise((r) => setTimeout(r)); // let newer messages in, so an outdated draft isn't spoken
      if (draft && id !== newest) throw new Error('outdated');
      const r = files ? await load(files) : await speak(text);
      self.postMessage({ id, ...r }, r ? [r.pcm.buffer] : []);
    } catch (e) { self.postMessage({ id, error: String(e) }); }
  });
};
