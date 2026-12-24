// English <-> Czech voice translator.
// Speech in: the browser's own recognition. Translation: Firefox's Bergamot models, on this device.
// Speech out: the device's own voice, or a downloaded one where it has none or its own stays silent.
import { Interpreter, tidy } from './interpret.js';

const VERSION = 'v1'; // change when a file in models/ or voice/ changes
const $ = (s) => document.querySelector(s);
const other = { en: 'cs', cs: 'en' };
const words = {
  en: { idle: 'Tap and talk', on: 'Listening… tap to stop', wait: 'Speaking…' },
  cs: { idle: 'Klepněte a mluvte', on: 'Poslouchám… klepněte pro konec', wait: 'Mluvím…' },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tell = (t) => { $('#status').textContent = t; };

// ---- Downloads: kept on the device after the first visit ----
const progress = {};
const address = (path) => new URL(`${path}?${VERSION}`, import.meta.url).href;
const store = () => caches.open('translator-' + VERSION).catch(() => null);
async function get(path) {
  const url = address(path), cache = await store();
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const chunks = [];
  progress[path] = 0;
  expect(path);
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
// What each download weighs, in MB, for the line that shows how far along it is.
const sizes = { 'encs-model.bin': 12.5, 'encs-lex.bin': 1.8, 'csen-model.bin': 22.8, 'csen-lex.bin': 2.5, 'jirka-enc.bin': 10.1, 'jirka-dec.bin': 3.2, 'alba-enc.bin': 10.2, 'alba-dec.bin': 3.2, 'ort-wasm-simd-threaded.wasm': 3.8 };
let total = 0;
const expected = new Set();
const expect = (path) => { if (!expected.has(path)) { expected.add(path); total += sizes[path.split('/')[1]] || 0; } };
const showProgress = () => {
  const mb = (n) => Math.round(n / 1e6);
  tell(`Downloading: ${mb(Object.values(progress).reduce((a, b) => a + b, 0))} of ${Math.round(total)} MB, first time only`);
};

// ---- Workers ----
function worker(url, options, toMessage = (m) => m) {
  const w = new Worker(new URL(url, import.meta.url), options), waiting = new Map();
  let n = 0;
  w.onmessage = ({ data }) => {
    const [ok, fail, piece] = waiting.get(data.id);
    if (data.piece) return piece(data.piece);
    waiting.delete(data.id);
    data.error ? fail(new Error(data.error.message || data.error)) : ok(data.result ?? data);
  };
  return (message, transfer = [], piece) => new Promise((ok, fail) => { waiting.set(++n, [ok, fail, piece]); w.postMessage({ id: n, ...toMessage(message) }, transfer); });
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

async function translate(text, from) {
  await loadModel(from);
  const [r] = await mt(['translate', { models: [{ from, to: other[from] }], texts: [{ text, html: false }] }]);
  return r.target.text;
}

// ---- Speech out ----
const audio = new AudioContext();
const deviceVoice = (lang) => speechSynthesis?.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang) && !/espeak/i.test(v.name))
  .sort((a, b) => /google|natural|premium|enhanced/i.test(b.name) - /google|natural|premium|enhanced/i.test(a.name))[0];
// Voices that come with this page, for a language the device has no voice for, or whose voice won't speak.
const files = { cs: ['voice.json', 'espeak-cs.data', 'jirka'], en: ['voice-en.json', 'espeak-en.data', 'alba'] };
const bundled = {}, silent = {};
const loadVoice = (lang) => (bundled[lang] ??= (async () => {
  const tts = worker('voice/tts-worker.js', { type: 'module' }), [about, sounds, name] = files[lang];
  const [voice, espeak, enc, dec, wasm] = await Promise.all([get('voice/' + about), get('voice/' + sounds), unzip(`voice/${name}-enc.bin`), unzip(`voice/${name}-dec.bin`), get('voice/ort-wasm-simd-threaded.wasm')]);
  await tts({ load: { voice: JSON.parse(new TextDecoder().decode(voice)), espeak, enc, dec, wasm } }, [enc, dec, wasm]);
  if ($('#status').textContent.startsWith('Downloading')) tell('');
  return tts;
})().catch((e) => { delete bundled[lang]; throw e; }));

// A part being made: its pieces can be played as they arrive.
function make(tts, text, speed) {
  const s = { pieces: [], wake() {} };
  tts({ text, speed, rate: audio.sampleRate }, [], (pcm) => { s.pieces.push(pcm); s.wake(); }).catch((e) => { s.error = e; }).finally(() => { s.ready = true; s.wake(); });
  return s;
}
// Lines the pieces up back to back on the sound card's own clock, so there are no gaps or clicks between them.
let until = 0; // when the sound lined up so far ends
const left = () => Math.max(0, until - audio.currentTime);
async function playSound(s, started) {
  if (audio.state !== 'running') await Promise.race([audio.resume(), sleep(1000)]);
  if (audio.state !== 'running') throw new Error('sound is blocked');
  for (let first = true; ; first = false) {
    while (!s.pieces.length && !s.ready) await new Promise((r) => { s.wake = r; });
    if (s.error) throw s.error;
    const pcm = s.pieces.shift();
    if (!pcm) break;
    const buffer = audio.createBuffer(1, pcm.length, audio.sampleRate), node = audio.createBufferSource();
    buffer.copyToChannel(pcm, 0);
    node.buffer = buffer; node.connect(audio.destination);
    const at = Math.max(until, audio.currentTime + 0.02);
    node.start(at);
    until = at + buffer.duration;
    if (first) setTimeout(() => { mark('sound'); started(); }, (at - audio.currentTime) * 1000);
  }
}

function deviceSay(text, lang, voice, rate) {
  return new Promise((done, fail) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice.lang.replace('_', '-'); u.voice = voice; u.rate = rate;
    let began = 0;
    const end = (e) => { clearTimeout(noStart); clearTimeout(noEnd); e ? (speechSynthesis.cancel(), fail(new Error('voice: ' + e))) : done(); };
    const noStart = setTimeout(() => end('never started'), 3000);
    const noEnd = setTimeout(end, 6000 + text.length * 120); // some browsers never report the end
    u.onstart = () => { clearTimeout(noStart); began = performance.now(); mark('sound'); };
    // Some devices list a voice they can't use: it "finishes" at once and nothing is heard.
    u.onend = () => end(!began || performance.now() - began < Math.min(250, text.length * 10) ? 'no sound' : '');
    u.onerror = (e) => end(e.error);
    speechSynthesis.speak(u);
  });
}

// Things to say aloud, in order. A bundled voice starts on its sound straight away; a device's voice when its turn comes.
const queue = [];
let playing = false, waiting = 0;
// Catch up when the talking runs ahead, going by how many seconds are still to be said.
const behind = () => left() + queue.reduce((n, x) => n + x.text.length * 0.065, 0);
const pace = () => (together ? 1.1 : 1) + Math.min(0.3, behind() * 0.06);
const usable = (lang) => !silent[lang] && deviceVoice(lang);
function add(row, text, lang, end = true) {
  if (!tapped || !text) return;
  const speed = pace();
  const sound = usable(lang) ? null : loadVoice(lang).then((tts) => make(tts, text, speed));
  sound?.catch(() => {});
  queue.push({ row, text, lang, sound, end });
}
async function say({ row, text, lang, sound, end }) {
  const lit = () => { for (const x of document.querySelectorAll('.speaking')) if (x !== row) x.classList.remove('speaking'); row.classList.add('speaking'); };
  if (!sound && usable(lang)) {
    await quiet(true);
    lit();
    try { return await deviceSay(text, lang, usable(lang), pace() - 0.1); } catch (e) { console.warn(e); silent[lang] = true; }
    tell('This device’s own voice didn’t speak. Getting another one…');
  }
  await playSound(sound ? await sound : make(await loadVoice(lang), text, 1), lit);
  until += end ? 0.2 : 0.04; // a breath
  if (!sound) tell('');
}
// Waits until what is lined up has been heard, or (unless told to sit it out) there is more to line up.
const quiet = async (all) => { while (left() > 0.05 && (all || !queue.length)) await sleep(Math.min(50, left() * 1000)); };
async function play(force) {
  if (playing || (heard && !force && !together) || !queue.length) return; // never talk over someone who is mid-sentence
  playing = true;
  buttons();
  if (!together) {
    await pauseMic(); // so the page doesn't hear itself, and phones let go of the microphone and play sound
    if ('audioSession' in navigator) navigator.audioSession.type = 'playback'; // iPhones stay silent otherwise
  }
  while (queue.length) {
    const item = queue.shift();
    while (!item.sound && queue[0] && !queue[0].sound && queue[0].row === item.row) item.text += ' ' + queue.shift().text;
    try { await say(item); item.row.classList.remove('silent'); } catch (e) { console.warn(e); item.row.classList.add('silent'); tell('No sound for that one. Tap the words to try again.'); }
    await quiet();
  }
  for (const x of document.querySelectorAll('.speaking')) x.classList.remove('speaking');
  playing = false;
  if ('audioSession' in navigator) navigator.audioSession.type = 'auto';
  if (talking && !rec) listen(); else buttons();
}

// ---- What someone says: shown, translated and said while they talk ----
const times = {};
const mark = (what) => { times[what] = performance.now(); if (what === 'sound') window.dispatchEvent(new CustomEvent('spoken', { detail: { ...times } })); };
let mine = /^cs/.test(navigator.language) ? 'cs' : 'en'; // the language of whoever holds this device

function row(from, to) {
  $('#hint')?.remove();
  const el = document.createElement('div');
  el.className = 'msg ' + from;
  for (const [cls, lang] of [['src', from], ['out', to]]) {
    const p = document.createElement('p');
    p.className = cls; p.lang = lang;
    el.append(p);
  }
  $('#log').append(el);
  return el;
}
const bottom = () => { $('#log').scrollTop = $('#log').scrollHeight; };
const write = (p, text) => { if (p.textContent !== text) p.textContent = text; };
const fill = (el, small, big) => {
  if (small != null) write(el.children[0], small);
  if (big != null) write(el.children[1], big);
  bottom();
};
// The translation as it grows: solid once said, paler while later words can still change it.
function grow(el, text, done, settled) {
  const p = el.children[1], w = text.split(' '), sure = done ? text : w.slice(0, settled).join(' ');
  if (!p.children.length) { p.textContent = ''; p.append(document.createElement('span'), document.createElement('span')); p.lastChild.className = 'maybe'; }
  write(p.firstChild, sure);
  write(p.lastChild, done ? '' : text.slice(sure.length));
  bottom();
}

const open = {}; // the sentence each person is in the middle of
function sentence(who, from, to) {
  const same = from === to;
  return (open[who] ??= (() => {
    const el = row(from, to);
    return { el, it: new Interpreter(from, (t) => (same ? t : translate(t, from)), {
      show(out, last, settled) {
        grow(el, out, last, settled);
        if (who !== 'me') hear(el, out);
        // Tap any translation to hear it again.
        if (last) el.children[1].onclick = () => { add(el, out, to); play(true); };
      },
      say(part, end) { mark('translated'); add(el, part, to, end); play(); },
    }) };
  })());
}
// how: 'draft' while they talk, 'settle' when they've gone quiet but may go on, 'done' at the end.
function interpret(text, from, to, how, who = 'me', name = '') {
  const same = from === to, label = name ? name + ': ' : '', done = how === 'done', s = sentence(who, from, to);
  if (who !== 'me' || done) fill(s.el, same ? name : label + (done ? tidy(text, from) : text));
  s.begun = true;
  if (done) { mark('phrase'); delete open[who]; waiting++; }
  s.it.update(text, how).catch((e) => { console.error(e); fill(s.el, null, '⚠'); tell('Could not translate that. Check the connection and try again.'); }).then(() => {
    if (!done) return;
    waiting--;
    play();
    if (!playing && !rec && talking) listen();
  });
}

// What this device's own speaker says: into the room if anyone else is there, otherwise straight to the other language.
let ownRow = null;
function said(text, lang, how = 'done') {
  const done = how === 'done';
  if (!room?.others) return interpret(text, lang, other[lang], how);
  if (echo(text)) { if (done) { ownRow?.remove(); ownRow = null; } return; }
  room.send({ t: 'say', text, lang, draft: !done, ...(how === 'settle' && { settle: true }) });
  if (!done) return;
  ownRow ??= row(lang, lang);
  fill(ownRow, room.name || 'You', tidy(text, lang));
  ownRow = null;
}
// The words as they're heard, straight into their place in the conversation.
function live(text) {
  if (room?.others) {
    if (text && !echo(text)) { ownRow ??= row(talking, talking); fill(ownRow, room.name || 'You', text); } else { ownRow?.remove(); ownRow = null; }
  } else if (text) fill(sentence('me', talking, other[talking]).el, text);
  else if (open.me && !open.me.begun) { open.me.el.remove(); delete open.me; }
}

// ---- Speech in ----
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const android = /Android/.test(navigator.userAgent), phone = android || /iPhone|iPad/.test(navigator.userAgent);
const PAUSE = 900; // ms without new words that ends a sentence
const QUIET = 500; // ms without new words before the rest is said, while the sentence may still go on
const STEADY = 350; // ms a word has to stay the same before it counts as heard
const split = (t) => t.split(/\s+/).filter(Boolean);
const joins = /^(and|but|because|so|then|a|ale|protože|takže|pak|potom)$/i;
let talking = null, rec = null, heard = '', timer, ticker, tapped = false;

// Listening while speaking needs the browser to take the page's own voice out of the microphone. Chrome on a
// computer can do that for recognition; everywhere else the page speaks at each pause and listens again after.
const chrome = +(navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] || 0);
let together = !phone && chrome >= 135 && !/Edg|OPR/.test(navigator.userAgent) && !!navigator.mediaDevices?.getUserMedia;
let mic = null;
async function microphone() {
  if (window.testTrack) return window.testTrack;
  if (!mic || mic.readyState === 'ended') {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    mic = stream.getAudioTracks()[0];
    if (mic.getSettings().echoCancellation === false) together = false; // it would hear itself
  }
  return mic;
}
const problem = (name) => {
  stop(true);
  tell({ 'not-allowed': 'Please allow the microphone for this page, then tap again.', network: 'Speech recognition needs an internet connection. Tap to try again.', 'audio-capture': 'No microphone found.' }[name]);
};

async function listen() {
  pauseMic();
  const r = (rec = new Recognition()), lang = talking;
  let track;
  if (together) {
    try { track = await microphone(); } catch (e) {
      if (r !== rec) return;
      if (e.name === 'NotAllowedError') return problem('not-allowed');
      if (e.name === 'NotFoundError') return problem('audio-capture');
      together = false;
    }
    if (r !== rec) return;
  }
  r.lang = lang === 'cs' ? 'cs-CZ' : 'en-AU';
  r.continuous = !android; // Android repeats itself in continuous mode
  r.interimResults = true;
  let used = 0, all = [], steady = [], sent = 0, settled = false, last = 0, sure = 0;
  const send = (upTo = all.length) => {
    const t = all.slice(used, upTo).join(' ');
    used = upTo; sure = 0; heard = all.slice(used).join(' '); steady = []; sent = 0; settled = false;
    if (t) said(t, lang);
    live(heard);
  };
  r.onresult = (e) => {
    if (r !== rec) return;
    const lots = [...e.results].map((x) => x[0].transcript.trim());
    all = split(lots.join(' '));
    if (e.results[e.results.length - 1].isFinal) return send();
    const fresh = all.slice(used), now = performance.now(), from = fresh.findIndex((w, i) => steady[i]?.w !== w.toLowerCase());
    sure = split(lots.slice(0, -1).join(' ')).length - used; // all but the newest result is settled already
    if (from < 0 && fresh.length === steady.length) return tick(); // nothing new
    steady = fresh.map((w, i) => (from < 0 || i < from ? steady[i] : { w: w.toLowerCase(), at: now }));
    heard = fresh.join(' '); last = now; settled = false;
    live(heard);
    clearTimeout(timer);
    if (!heard) return;
    // Recognition can run a second or more behind the voice, so stopping it, which makes it hand over
    // everything it has heard, is what keeps the end of a sentence. It starts again straight after.
    // Where the page can listen while it speaks there's no need: late words simply come next.
    timer = setTimeout(() => { if (together) return send(); r.stop(); timer = setTimeout(() => { send(); if (r === rec) r.abort(); }, 2000); }, PAUSE);
    tick();
  };
  // Pass on what has been heard for sure, while the talking goes on.
  const tick = () => {
    const now = performance.now();
    if (together && heard && !settled && now - last > QUIET) { settled = true; return said(heard, lang, 'settle'); }
    const wobbly = steady.findIndex((x, i) => i >= sure && now - x.at < STEADY), n = wobbly < 0 ? steady.length : wobbly;
    // Someone talking on and on without a pause: start a new sentence at a joining word.
    if (n > 24) { const cut = steady.findLastIndex((x, i) => i > 9 && i < n - 3 && joins.test(x.w)); if (cut > 0) return send(used + cut); }
    if (n <= sent || n < 3) return;
    sent = n;
    said(all.slice(used, used + n).join(' '), lang, 'draft');
  };
  ticker = setInterval(tick, 100);
  r.onerror = (e) => {
    if (r !== rec) return;
    if (e.error === 'service-not-allowed') problem('not-allowed');
    else if (['not-allowed', 'network', 'audio-capture'].includes(e.error)) problem(e.error);
  };
  const began = performance.now();
  r.onend = () => {
    if (r !== rec) return;
    clearTimeout(timer); clearInterval(ticker);
    if (heard) send();
    if (!talking) { rec = null; release(); return buttons(); }
    if (waiting && !together) { rec = null; return; } // something is about to be spoken: stay off the microphone until then
    const again = () => { if (r === rec && talking && (together || !playing)) listen(); };
    if (performance.now() - began > 1000) again(); else setTimeout(again, 500); // don't spin if it keeps failing
  };
  try { track ? r.start(track) : r.start(); } catch (e) { console.warn(e); }
  buttons();
}
function release() { mic?.stop(); mic = null; }
function pauseMic() {
  clearTimeout(timer); clearInterval(ticker);
  heard = ''; live('');
  const r = rec; rec = null;
  buttons();
  const settle = phone ? 200 : 0; // phones need a moment to switch from listening to speaking
  if (!r) return sleep(settle);
  const off = new Promise((done) => r.addEventListener('end', done));
  r.abort();
  return Promise.race([off.then(() => sleep(settle)), sleep(700)]);
}
function stop(now) {
  const t = heard, lang = talking, r = rec;
  talking = null;
  if (r && !now) { // let recognition hand over the last words first
    clearTimeout(timer); r.stop(); timer = setTimeout(() => { if (r === rec) stop(true); }, 2000);
    return buttons();
  }
  pauseMic(); release();
  if (t) said(t, lang);
  play();
}
function buttons() {
  for (const b of document.querySelectorAll('#talk button')) {
    const on = b.dataset.lang === talking, w = words[b.dataset.lang];
    b.setAttribute('aria-pressed', on); b.classList.toggle('paused', on && playing && !together);
    b.querySelector('small').textContent = !on ? w.idle : playing && !together ? w.wait : w.on;
  }
}
// Browsers only allow sound after a tap, and phones only stay awake if asked.
function wake() {
  if (!tapped) {
    audio.resume();
    // iPhones only let a page talk if the first word comes from a tap. Elsewhere an empty one can block the queue.
    if (/iPhone|iPad/.test(navigator.userAgent)) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  }
  tapped = true;
  document.body.classList.add('tapped');
  if (!wake.lock || wake.lock.released) navigator.wakeLock?.request('screen').then((l) => { wake.lock = l; }, () => {});
}
document.addEventListener('click', wake, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && tapped) wake(); });
$('#talk').onclick = (e) => {
  const lang = e.target.closest('button')?.dataset.lang;
  if (!lang) return;
  if (mine !== lang) { mine = lang; room?.me(); }
  if (!Recognition) { typed(lang); return; }
  if (talking === lang) return stop();
  if (talking) stop(true);
  talking = lang;
  if (!playing || together) listen(); else buttons();
};
// No speech recognition here (Firefox, for one): type instead.
function typed(lang) {
  const f = $('#type');
  f.hidden = false; f.text.lang = lang; f.text.placeholder = lang === 'cs' ? 'Napište česky' : 'Type in English'; f.text.focus();
  tell('This browser can’t turn speech into text. Chrome, Edge and Safari can. You can type instead.');
  f.onsubmit = (e) => { e.preventDefault(); if (f.text.value.trim()) said(f.text.value.trim(), lang); f.text.value = ''; };
}

// ---- Rooms: everyone's words go round as text, and each device does its own translating and talking ----
const RELAY = location.hostname === 'localhost' ? 'ws://localhost:8787' : 'wss://translator-relay.mahda.workers.dev';
let room = null;
const recent = []; // what came in lately, so a microphone that hears another device's voice doesn't send it round again
function echo(text) {
  const w = text.toLowerCase().match(/\p{L}+/gu) || [], now = performance.now();
  return recent.some((r) => now - r.at < 20000 && w.length > 2 && w.filter((x) => r.words.has(x)).length / w.length > 0.7);
}
function hear(row, text) {
  const i = recent.findIndex((x) => x.row === row);
  if (i >= 0) recent.splice(i, 1);
  recent.push({ row, at: performance.now(), words: new Set(text.toLowerCase().match(/\p{L}+/gu)) });
  if (recent.length > 8) recent.shift();
}
const code = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join('');

function join(id) {
  let ws, wait = 500, beat, gone = false;
  const waiting = [], self = code(16);
  room = {
    id, name: localStorage.translatorName || '',
    send(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); else if (m.t === 'say' && !m.draft) waiting.push(m); },
    me() { this.send({ t: 'me', name: this.name, lang: mine }); },
    leave(why = '') { gone = true; clearInterval(beat); ws.close(); room = null; history.replaceState(null, '', location.pathname); document.body.classList.remove('room'); tell(why); },
  };
  const r = room;
  (function connect() {
    ws = new WebSocket(`${RELAY}/r/${id}?id=${self}`);
    ws.onopen = () => { wait = 500; r.me(); waiting.splice(0).forEach((m) => r.send(m)); clearInterval(beat); beat = setInterval(() => ws.readyState === 1 && ws.send('ping'), 30000); };
    ws.onmessage = ({ data }) => {
      if (data === 'pong') return;
      const m = JSON.parse(data);
      if (m.t === 'people') {
        const others = m.people.filter((p) => p.id !== self);
        r.others = others.length;
        if (others.length && !r.met) { r.met = true; $('#invite').open = false; }
        $('#people').textContent = others.length ? 'With you: ' + others.map((p) => `${p.name || 'Guest'} (${p.lang === 'cs' ? 'čeština' : 'English'})`).join(', ') : 'Nobody else is here yet. Share the link.';
      } else if (m.t === 'say') interpret(m.text, m.lang, mine, m.settle ? 'settle' : m.draft ? 'draft' : 'done', m.from, m.name || 'Guest');
    };
    ws.onclose = (e) => {
      if (gone) return;
      if (e.code === 4001) return r.leave('That room is full.');
      if (e.code === 4002) return r.leave('That room has closed. Start a new one.');
      $('#people').textContent = 'Connecting…';
      setTimeout(connect, wait); wait = Math.min(wait * 2, 8000);
    };
  })();
  history.replaceState(null, '', '#' + id);
  document.body.classList.add('room');
  $('#link').textContent = location.href.replace(/^https?:\/\//, '');
  $('#name').value = r.name;
  import('./lib/qrcode.mjs').then(({ qrcode, default: d }) => { const q = (qrcode || d)(0, 'L'); q.addData(location.href); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 16, scalable: true }); });
}
$('#start').onclick = () => { if (room) return room.leave(); join(code(16)); $('#invite').open = true; };
$('#name').onchange = (e) => { if (!room) return; room.name = localStorage.translatorName = e.target.value.trim().slice(0, 24); room.me(); };
$('#share').onclick = async () => {
  try { if (navigator.share && /Android|iPhone|iPad/.test(navigator.userAgent)) await navigator.share({ url: location.href }); else { await navigator.clipboard.writeText(location.href); tell('Link copied'); } } catch {}
};
const linked = () => { const id = location.hash.slice(1); if (/^[a-z2-7]{16}$/.test(id) && id !== room?.id) { room?.leave(); join(id); } };
addEventListener('hashchange', linked);
linked();

// ---- Start fetching everything as soon as the page opens ----
(async () => {
  if (speechSynthesis && !speechSynthesis.getVoices().length) await new Promise((r) => { speechSynthesis.onvoiceschanged = r; setTimeout(r, 1000); });
  const needsVoice = !deviceVoice('cs');
  // In a room this device only needs the other language turned into its own.
  const first = room ? other[mine] : mine;
  const cache = await store(), big = ['encs-model.bin', 'encs-lex.bin', 'csen-model.bin', 'csen-lex.bin'].map((f) => 'models/' + f);
  if (needsVoice) big.push(...['jirka-enc.bin', 'jirka-dec.bin', 'ort-wasm-simd-threaded.wasm'].map((f) => 'voice/' + f));
  const missing = [];
  for (const f of big) if (!(await cache?.match(address(f)))) { expect(f); missing.push(f); }
  try {
    const steps = [() => loadModel(first), () => loadModel(other[first])];
    if (needsVoice) steps.splice(first === 'en' ? 1 : 2, 0, () => loadVoice('cs')); // an English speaker needs the Czech voice first
    // On a first visit what is needed first is downloaded first. After that everything starts up side by side.
    if (missing.length) for (const step of steps) await step(); else await Promise.all(steps.map((step) => step()));
    if ($('#status').textContent.startsWith('Downloading')) tell('Ready');
    window.dispatchEvent(new Event('ready'));
    for (const old of ['voice/jirka.onnx', 'voice/alba.onnx']) cache?.delete(address(old)); // from an earlier version
  } catch (e) { console.error(e); tell('Something didn’t download. Check the connection and reload the page.'); }
})();
window.translatorTest = { said, async sound(text, lang) { const s = make(await loadVoice(lang), text, 1); while (!s.ready) await sleep(20); return s; } };
