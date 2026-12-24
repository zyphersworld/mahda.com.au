// English <-> Czech voice translator.
// Speech in: the browser's own recognition. Translation: Firefox's Bergamot models, on this device.
// Speech out: the device's own voice, or a downloaded Czech one where there is none.
const VERSION = 'v1'; // change when a file in models/ or voice/ changes
const $ = (s) => document.querySelector(s);
const other = { en: 'cs', cs: 'en' };
const words = {
  en: { idle: 'Tap and talk', on: 'Listening… tap to stop', wait: 'Speaking…' },
  cs: { idle: 'Klepněte a mluvte', on: 'Poslouchám… klepněte pro konec', wait: 'Mluvím…' },
};
const tell = (t) => { $('#status').textContent = t; };

// ---- Downloads: kept on the device after the first visit ----
const progress = {};
async function get(path) {
  const url = new URL(`${path}?${VERSION}`, import.meta.url).href;
  const cache = await caches.open('translator-' + VERSION).catch(() => null);
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const chunks = [];
  progress[path] = 0;
  for (const r = res.body.getReader(); ;) {
    const { done, value } = await r.read();
    if (done) break;
    chunks.push(value);
    progress[path] += value.length;
    showProgress();
  }
  const blob = new Blob(chunks);
  await cache?.put(url, new Response(blob)).catch(() => {}); // no room left: just download again next time
  return blob.arrayBuffer();
}
const unzip = async (path) => new Response(new Blob([await get(path)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
let total = 0;
const showProgress = () => {
  const mb = (n) => Math.round(n / 1e6);
  tell(`Getting ready: ${mb(Object.values(progress).reduce((a, b) => a + b, 0))} of about ${total} MB, first visit only`);
};

// ---- Workers ----
function worker(url, options, toMessage = (m) => m) {
  const w = new Worker(new URL(url, import.meta.url), options), waiting = new Map();
  let n = 0;
  w.onmessage = ({ data }) => {
    const [ok, fail] = waiting.get(data.id); waiting.delete(data.id);
    data.error ? fail(new Error(data.error.message || data.error)) : ok(data.result ?? data);
  };
  return (message, transfer = []) => new Promise((ok, fail) => { waiting.set(++n, [ok, fail]); w.postMessage({ id: n, ...toMessage(message) }, transfer); });
}

// ---- Translation ----
const mt = worker('engine/translator-worker.js', {}, ([name, ...args]) => ({ name, args }));
const engine = mt(['initialize', { cacheSize: 0 }]);
const models = {};
const loadModel = (from) => (models[from] ??= (async () => {
  const to = other[from], file = (kind) => unzip(`models/${from}${to}-${kind}.bin`);
  const [model, shortlist, vocab] = await Promise.all([file('model'), file('lex'), file('vocab')]);
  await engine;
  await mt(['loadTranslationModel', { from, to }, { model, shortlist, vocabs: [vocab] }], [model, shortlist, vocab]);
  await mt(['translate', { models: [{ from, to }], texts: [{ text: 'Ok.', html: false }] }]); // warm up
})());

const question = {
  en: /^(what|where|when|who|why|how|which|whose|is|are|am|do|does|did|can|could|would|will|shall|should|have|has|was|were|may)\b/i,
  cs: /^(kdo|co|kde|kdy|kam|odkud|jak|jaký|jaká|jaké|proč|kolik|který|která|které|čí|můžete|můžeš|mohu|můžu|máte|máš|chcete|chceš|víte|víš|jste|jsi|je to|znáte|umíte)(?=\s|$)/i,
};
// Recognised speech has no capitals or full stops, and the models translate better with them.
const tidy = (text, lang) => {
  text = text.trim().replace(/^\p{L}/u, (c) => c.toUpperCase());
  return /[.!?…]$/.test(text) ? text : text + (question[lang].test(text) ? '?' : '.');
};
async function translate(text, from) {
  await loadModel(from);
  const [r] = await mt(['translate', { models: [{ from, to: other[from] }], texts: [{ text, html: false }] }]);
  return r.target.text;
}

// ---- Speech out ----
const audio = new AudioContext();
const deviceVoice = (lang) => speechSynthesis?.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang) && !/espeak/i.test(v.name))
  .sort((a, b) => /google|natural|premium|enhanced/i.test(b.name) - /google|natural|premium|enhanced/i.test(a.name))[0];
let czech;
const loadCzech = () => (czech ??= (async () => {
  const tts = worker('voice/tts-worker.js', { type: 'module' });
  const [voice, espeak, model] = await Promise.all([get('voice/voice.json'), get('voice/espeak-cs.data'), get('voice/jirka.onnx')]);
  await tts({ load: { voice: JSON.parse(new TextDecoder().decode(voice)), espeak, model } }, [model]);
  return tts;
})());

// Gets the sound ready straight away and returns a function that plays it.
function prepare(text, lang) {
  const voice = deviceVoice(lang);
  if (lang === 'cs' && !voice) {
    const ready = loadCzech().then((tts) => tts({ text }));
    ready.catch(() => {});
    return async () => {
      const { pcm, rate } = await ready;
      const buffer = audio.createBuffer(1, pcm.length, rate), node = audio.createBufferSource();
      buffer.copyToChannel(pcm, 0);
      node.buffer = buffer; node.connect(audio.destination);
      await audio.resume();
      await new Promise((done) => { node.onended = done; node.start(); mark('sound'); });
    };
  }
  return () => new Promise((done, fail) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'cs' ? 'cs-CZ' : 'en-AU';
    if (voice) u.voice = voice;
    const stuck = setTimeout(done, 5000 + text.length * 120); // some browsers never report the end
    u.onstart = () => mark('sound');
    u.onend = () => { clearTimeout(stuck); done(); };
    u.onerror = (e) => { clearTimeout(stuck); fail(new Error('voice: ' + e.error)); };
    speechSynthesis.speak(u);
  });
}

const queue = [];
let playing = false;
async function play() {
  if (playing || heard || !queue.length) return; // never talk over someone who is mid-sentence
  playing = true;
  pauseMic(); // so the page doesn't hear itself
  while (queue.length) {
    const { row, say } = queue.shift();
    row.classList.add('speaking');
    try { await say(); } catch (e) { console.warn(e); tell('No sound for that one. The words are on the screen.'); }
    row.classList.remove('speaking');
  }
  playing = false;
  if (talking) listen();
}

// ---- One phrase: show it, translate it, say it ----
const times = {};
const mark = (what) => { times[what] = performance.now(); if (what === 'sound') window.dispatchEvent(new CustomEvent('spoken', { detail: { ...times } })); };
let order = Promise.resolve();
function phrase(text, from) {
  mark('phrase');
  text = tidy(text, from);
  $('#hint')?.remove();
  const row = document.createElement('div'), src = document.createElement('p'), out = document.createElement('p');
  row.className = 'msg ' + from; src.className = 'src'; out.className = 'out'; out.lang = other[from]; src.lang = from;
  src.textContent = text; out.textContent = '…';
  row.append(src, out);
  const log = $('#log'); log.append(row); log.scrollTop = log.scrollHeight;
  order = order.then(async () => {
    try {
      out.textContent = await translate(text, from);
      mark('translated');
      log.scrollTop = log.scrollHeight;
      queue.push({ row, say: prepare(out.textContent, other[from]) });
      play();
    } catch (e) { console.error(e); out.textContent = '⚠'; tell('Could not translate that. Check the connection and try again.'); }
  });
}

// ---- Speech in ----
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const android = /Android/.test(navigator.userAgent);
const PAUSE = 800; // ms of silence that ends a phrase
let talking = null, rec = null, heard = '', used = 0, timer;

function listen() {
  pauseMic();
  const r = rec = new Recognition(), lang = talking;
  r.lang = lang === 'cs' ? 'cs-CZ' : 'en-AU';
  r.continuous = !android; // Android repeats itself in continuous mode
  r.interimResults = true;
  used = 0;
  r.onresult = (e) => {
    if (r !== rec) return;
    const all = [...e.results].map((x) => x[0].transcript).join(' ').trim().split(/\s+/).filter(Boolean);
    heard = all.slice(used).join(' ');
    show(heard);
    clearTimeout(timer);
    const send = () => { used = all.length; const t = heard; heard = ''; show(''); if (t) phrase(t, lang); };
    if (e.results[e.results.length - 1].isFinal) send(); else timer = setTimeout(send, PAUSE);
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { stop(); tell('Please allow the microphone for this page, then tap again.'); }
    else if (e.error === 'network') { stop(); tell('Speech recognition needs an internet connection. Tap to try again.'); }
    else if (e.error === 'audio-capture') { stop(); tell('No microphone found.'); }
  };
  r.onend = () => { if (r === rec && talking && !playing) setTimeout(() => { if (r === rec && talking && !playing) listen(); }, 150); };
  try { r.start(window.testTrack); } catch (e) { console.warn(e); }
  buttons();
}
function pauseMic() { clearTimeout(timer); heard = ''; show(''); const r = rec; rec = null; r?.abort(); buttons(); }
function stop() { const t = heard, lang = talking; talking = null; pauseMic(); if (t) phrase(t, lang); }
const show = (t) => { $('#live').hidden = !t; $('#live').textContent = t; };
function buttons() {
  for (const b of document.querySelectorAll('#talk button')) {
    const on = b.dataset.lang === talking, w = words[b.dataset.lang];
    b.setAttribute('aria-pressed', on); b.classList.toggle('paused', on && playing);
    b.querySelector('small').textContent = !on ? w.idle : playing ? w.wait : w.on;
  }
}
$('#talk').onclick = (e) => {
  const lang = e.target.closest('button')?.dataset.lang;
  if (!lang) return;
  audio.resume();
  speechSynthesis?.speak(new SpeechSynthesisUtterance('')); // lets iPhones speak later
  if (!Recognition) { typed(lang); return; }
  if (talking === lang) return stop();
  if (talking) stop();
  talking = lang;
  if (!playing) listen(); else buttons();
};
// No speech recognition here (Firefox, for one): type instead.
function typed(lang) {
  const f = $('#type');
  f.hidden = false; f.text.lang = lang; f.text.placeholder = lang === 'cs' ? 'Napište česky' : 'Type in English'; f.text.focus();
  tell('This browser can’t turn speech into text. Chrome, Edge and Safari can. You can type instead.');
  f.onsubmit = (e) => { e.preventDefault(); if (f.text.value.trim()) phrase(f.text.value, lang); f.text.value = ''; };
}

// ---- Start fetching everything as soon as the page opens ----
(async () => {
  if (speechSynthesis && !speechSynthesis.getVoices().length) await new Promise((r) => { speechSynthesis.onvoiceschanged = r; setTimeout(r, 1000); });
  const needsVoice = !deviceVoice('cs');
  total = needsVoice ? 60 : 41;
  const first = /^cs/.test(navigator.language) ? 'cs' : 'en';
  try {
    await loadModel(first);
    await loadModel(other[first]);
    if (needsVoice) await loadCzech();
    tell('Ready');
    window.dispatchEvent(new Event('ready'));
  } catch (e) { console.error(e); tell('Something didn’t download. Check the connection and reload the page.'); }
})();
window.translatorTest = { phrase };
