// Live voice translator between English and another language.
// Speech in: the browser's own recognition. Translation: Firefox's Bergamot models, on this device.
// Speech out: the device's own voice, or a downloaded one where it has none or its own stays silent.
import { Interpreter, tidy, split, glue, joins } from './interpret.js';
import L from './languages.js';
import catalog from './catalog.js';

const VERSION = 'v1'; // change when a file in models/ or voice/ changes
const $ = (s) => document.querySelector(s);
const known = (code) => (L[code] ? code : '');
// A browser's language ("pt-BR", "no", "zh-TW") as one of ours.
const ours = (tag) => known({ no: 'nb', nn: 'nb', iw: 'he', in: 'id', fil: 'tl' }[tag.split('-')[0]] || (/^zh-(TW|HK|MO|Hant)/i.test(tag) ? 'zh-tw' : tag.split('-')[0]));
const spoken = [...new Set((navigator.languages || [navigator.language]).map(ours).filter(Boolean))];
// One button is always English. The other is the last language picked, or the one this browser is set to, or Czech.
let theirs = (localStorage.translatorLanguage !== 'en' && known(localStorage.translatorLanguage || '')) || spoken.find((x) => x !== 'en') || 'cs';
const other = (lang) => (lang === 'en' ? theirs : 'en');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tell = (t) => { $('#status').textContent = t; };

// ---- Downloads: kept on the device after the first visit ----
// Czech and the page's English voice come with the page. Every other language's files are on their own address.
const FILES = location.hostname === 'localhost' ? 'http://localhost:8788/' : 'https://translator-files.mahda.workers.dev/';
const here = (prefix) => (m, v) => ({ model: [[`models/${prefix}-model.bin`, m]], vocabs: [[[`models/${prefix}-vocab.bin`, v]]] });
const voiceHere = (about, sounds, name) => ({ about: [['voice/' + about, 2e3]], sounds: [['voice/' + sounds, 8e5]], enc: [[`voice/${name}-enc.bin`, 10.2e6]], dec: [[`voice/${name}-dec.bin`, 3.2e6]] });
const files = {
  ...catalog,
  cs: { out: here('encs')(12.5e6, 4e5), in: here('csen')(22.8e6, 4e5), voice: voiceHere('voice.json', 'espeak-cs.data', 'jirka') },
  en: { voice: voiceHere('voice-en.json', 'espeak-en.data', 'alba') },
};
const ENGINE = [['voice/ort-wasm.bin', 3.8e6]]; // runs the downloaded voices
const address = (path) => (/^(models|voice)\//.test(path) ? new URL(`${path}?${VERSION}`, import.meta.url).href : FILES + path);
let store = null; // opened once
const cache = () => (store ??= caches.open('translator-' + VERSION).catch(() => null));

const wanted = new Map(); // what is being downloaded: path -> [bytes so far, size]
let about = ''; // the language it is for
const showProgress = () => {
  let so = 0, total = 0;
  for (const [a, b] of wanted.values()) { so += Math.min(a, b); total += b; }
  tell(`Downloading ${about}: ${Math.round(so / 1e6)} of ${Math.round(total / 1e6)} MB, first time only`);
};
const finished = () => { if ($('#status').textContent.startsWith('Downloading')) tell(''); };
const loading = {};
const get = (path, size) => (loading[path] ??= fetchFile(path, size).finally(() => { delete loading[path]; }));
async function fetchFile(path, size) {
  const url = address(path), kept = await cache();
  const hit = await kept?.match(url);
  if (hit) return hit.blob();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const chunks = [], count = wanted.get(path) || [0, size];
  wanted.set(path, count);
  for (const r = res.body.getReader(); ;) {
    const { done, value } = await r.read();
    if (done) break;
    chunks.push(value);
    count[0] += value.length;
    showProgress();
  }
  const blob = new Blob(chunks);
  await kept?.put(url, new Response(blob)).catch(() => {}); // no room left: just download again next time
  return blob;
}
// One thing, which may come in several parts and may be compressed.
async function load(parts) {
  const blob = new Blob(await Promise.all(parts.map(([path, size]) => get(path, size))));
  const [a, b] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  return a === 0x1f && b === 0x8b ? new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : blob.arrayBuffer();
}
const parts = (x) => (x ? [...(x.model || []), ...(x.vocabs?.flat() || []), ...(x.about || []), ...(x.sounds || []), ...(x.enc || []), ...(x.dec || [])] : []);
async function missing(list) {
  const kept = await cache(), have = new Set((await kept?.keys())?.map((r) => r.url));
  return list.filter(([path]) => !have.has(address(path)));
}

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
  const ask = (message, transfer = [], piece) => new Promise((ok, fail) => { waiting.set(++n, [ok, fail, piece]); w.postMessage({ id: n, ...toMessage(message) }, transfer); });
  ask.end = () => w.terminate();
  return ask;
}

// ---- Translation ----
// Each language has a translating worker of its own, so several can work at once and one can be let go.
const engines = {};
const engine = (lang) => (engines[lang] ??= (() => {
  const w = worker('engine/translator-worker.js', {}, ([name, ...args]) => ({ name, args })), up = w(['initialize', { cacheSize: 0 }]);
  const mt = async (...message) => { await up; return w(...message); };
  mt.end = w.end;
  return mt;
})());
// Every model goes to or from English, so between two other languages the words pass through English.
const models = {};
const leg = (from, to) => (models[from + to] ??= (async () => {
  const f = from === 'en' ? files[to].out : files[from].in, mt = engine(from === 'en' ? to : from);
  const [model, ...vocabs] = await Promise.all([f.model, ...f.vocabs].map(load));
  await mt(['loadTranslationModel', { from, to }, { model, vocabs }], [model, ...vocabs]);
  await mt(['translate', { models: [{ from, to }], texts: [{ text: 'Ok.', html: false }] }]); // warm up
})().catch((e) => { delete models[from + to]; throw e; }));
const legs = (from, to) => (from === to ? [] : from === 'en' || to === 'en' ? [[from, to]] : [[from, 'en'], ['en', to]]);

async function translate(text, from, to) {
  for (const [a, b] of legs(from, to)) {
    await leg(a, b);
    const [r] = await engine(a === 'en' ? b : a)(['translate', { models: [{ from: a, to: b }], texts: [{ text, html: false }] }]);
    text = r.target.text;
  }
  return text.replace(/^- /, '');
}

// ---- Speech out ----
const audio = new AudioContext();
const marks = {};
const deviceVoice = (lang) => {
  const starts = (marks[lang] ??= (L[lang].voices || lang).split(' '));
  return globalThis.speechSynthesis?.getVoices().filter((v) => { const tag = v.lang.toLowerCase().replace('_', '-'); return starts.some((x) => (tag + '-').startsWith(x + '-')) && !/espeak/i.test(v.name); })
    .sort((a, b) => /google|natural|premium|enhanced/i.test(b.name) - /google|natural|premium|enhanced/i.test(a.name) || (b.lang.replace('_', '-') === L[lang].tag) - (a.lang.replace('_', '-') === L[lang].tag))[0];
};
// Voices that come with this page, for a language the device has no voice for, or whose voice won't speak.
const bundled = {}, silent = {};
const loadVoice = (lang) => (bundled[lang] ??= (async () => {
  const f = files[lang]?.voice;
  if (!f) throw new Error('no voice for ' + lang);
  const tts = worker('voice/tts-worker.js', { type: 'module' });
  const [voice, espeak, enc, dec, wasm] = await Promise.all([f.about, f.sounds, f.enc, f.dec, ENGINE].map(load));
  await tts({ load: { voice: JSON.parse(new TextDecoder().decode(voice)), espeak, enc, dec, wasm } }, [enc, dec, wasm]);
  finished();
  return tts;
})().catch((e) => { delete bundled[lang]; throw e; }));
const usable = (lang) => !silent[lang] && deviceVoice(lang);
const speaks = (lang) => usable(lang) || files[lang]?.voice; // otherwise words only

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
    const noEnd = setTimeout(end, 6000 + long(text, lang) * 2000); // some browsers never report the end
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
const long = (text, lang) => text.length * (L[lang].dense ? 0.2 : 0.065); // about how many seconds it takes to say
const behind = () => left() + queue.reduce((n, x) => n + long(x.text, x.lang), 0);
const pace = () => (together ? 1.1 : 1) + Math.min(0.3, behind() * 0.06);
function add(row, text, lang, end = true) {
  if (!tapped || !text) return;
  if (!speaks(lang)) return tell(`No ${L[lang].english || 'English'} voice on this device, so you get the words only.`);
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
    if (!files[lang]?.voice) throw new Error('no other voice');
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
let mine = spoken[0] === theirs ? theirs : 'en'; // the language of whoever holds this device

function row(from, to) {
  $('#hint')?.remove();
  const el = document.createElement('div');
  el.className = 'msg ' + (from === 'en' ? 'en' : 'other');
  for (const [cls, lang] of [['src', from], ['out', to]]) {
    const p = document.createElement('p');
    p.className = cls; p.lang = L[lang].tag; p.dir = 'auto';
    el.append(p);
  }
  el.to = to;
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
function grow(el, sure, maybe, done) {
  const p = el.children[1];
  if (!p.children.length) { p.textContent = ''; p.append(document.createElement('span'), document.createElement('span')); p.lastChild.className = 'maybe'; }
  const gap = sure && maybe && !L[el.to].dense ? ' ' : '';
  write(p.firstChild, done ? sure + gap + maybe : sure);
  write(p.lastChild, done ? '' : gap + maybe);
  bottom();
}

const open = {}; // the sentence each person is in the middle of
function sentence(who, from, to) {
  const same = from === to;
  return (open[who] ??= (() => {
    const el = row(from, to);
    return { el, it: new Interpreter(from, to, (t) => (same ? t : translate(t, from, to)), {
      show(sure, maybe, last) {
        grow(el, sure, maybe, last);
        const out = el.children[1].textContent;
        if (who !== 'me') hear(el, out, to);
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
  if (!room?.others) return interpret(text, lang, other(lang), how);
  if (echo(text, lang)) { if (done) { ownRow?.remove(); ownRow = null; } return; }
  room.send({ t: 'say', text, lang, draft: !done, ...(how === 'settle' && { settle: true }) });
  if (!done) return;
  ownRow ??= row(lang, lang);
  fill(ownRow, room.name || 'You', tidy(text, lang));
  ownRow = null;
}
// The words as they're heard, straight into their place in the conversation.
function live(text) {
  if (room?.others) {
    if (text && !echo(text, talking)) { ownRow ??= row(talking, talking); fill(ownRow, room.name || 'You', text); } else { ownRow?.remove(); ownRow = null; }
  } else if (text) fill(sentence('me', talking, other(talking)).el, text);
  else if (open.me && !open.me.begun) { open.me.el.remove(); delete open.me; }
}

// ---- Speech in ----
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const android = /Android/.test(navigator.userAgent), phone = android || /iPhone|iPad/.test(navigator.userAgent);
const PAUSE = 900; // ms without new words that ends a sentence
const QUIET = 500; // ms without new words before the rest is said, while the sentence may still go on
const STEADY = 350; // ms a word has to stay the same before it counts as heard
let talking = null, rec = null, heard = '', timer, ticker, tapped = false, ready = false;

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
  r.lang = L[lang].hear || navigator.languages?.find((x) => x.length > 3 && ours(x) === lang) || L[lang].tag; // the speaker's own kind of English, Spanish…
  r.continuous = !android; // Android repeats itself in continuous mode
  r.interimResults = true;
  let used = 0, all = [], steady = [], sent = 0, settled = false, last = 0, sure = 0;
  const send = (upTo = all.length) => {
    const t = glue(all.slice(used, upTo), lang);
    used = upTo; sure = 0; heard = glue(all.slice(used), lang); steady = []; sent = 0; settled = false;
    if (t) said(t, lang);
    live(heard);
  };
  r.onresult = (e) => {
    if (r !== rec) return;
    const lots = [...e.results].map((x) => x[0].transcript.trim());
    all = split(lots.join(' '), lang);
    if (e.results[e.results.length - 1].isFinal) return send();
    const fresh = all.slice(used), now = performance.now(), from = fresh.findIndex((w, i) => steady[i]?.w !== w.toLowerCase());
    sure = split(lots.slice(0, -1).join(' '), lang).length - used; // all but the newest result is settled already
    if (from < 0 && fresh.length === steady.length) return tick(); // nothing new
    steady = fresh.map((w, i) => (from < 0 || i < from ? steady[i] : { w: w.toLowerCase(), at: now }));
    heard = glue(fresh, lang); last = now; settled = false;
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
    if (n > 24) { const cut = steady.findLastIndex((x, i) => i > 9 && i < n - 3 && joins(x.w, lang)); if (cut > 0) return send(used + cut); }
    if (n <= sent || n < 3) return;
    sent = n;
    said(glue(all.slice(used, used + n), lang), lang, 'draft');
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
  ready = false; // "Listening" only shows once it is
  r.onaudiostart = r.onstart = () => { if (r === rec && !ready) { ready = true; buttons(); } };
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
    const on = b.dataset.lang === talking, l = L[b.dataset.lang];
    b.setAttribute('aria-pressed', on); b.classList.toggle('paused', on && playing && !together);
    write(b.querySelector('small'), !on ? l.tap : playing && !together ? '🔊' : ready ? l.on : '…');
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
  if (mine !== lang) { mine = lang; if (room) { room.me(); prepare(); } }
  if (!Recognition) { typed(lang); return; }
  if (talking === lang) return stop();
  if (talking) stop(true);
  talking = lang;
  if (!playing || together) listen(); else buttons();
};
// No speech recognition here (Firefox, for one): type instead.
function typed(lang) {
  const f = $('#type');
  f.hidden = false; f.text.lang = L[lang].tag; f.text.dir = 'auto'; f.text.placeholder = lang === 'en' ? 'Type in English' : `Type in ${L[lang].english} (${L[lang].name})`; f.text.focus();
  tell('This browser can’t turn speech into text. Chrome, Edge and Safari can. You can type instead.');
  f.onsubmit = (e) => { e.preventDefault(); if (f.text.value.trim()) said(f.text.value.trim(), lang); f.text.value = ''; };
}

// ---- Rooms: everyone's words go round as text, and each device does its own translating and talking ----
const RELAY = location.hostname === 'localhost' ? 'ws://localhost:8787' : 'wss://translator-relay.mahda.workers.dev';
let room = null;
const recent = []; // what came in lately, so a microphone that hears another device's voice doesn't send it round again
const sounds = (text, lang) => split(text.toLowerCase(), lang).map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, '')).filter(Boolean);
function echo(text, lang) {
  const w = sounds(text, lang), now = performance.now();
  return recent.some((r) => now - r.at < 20000 && w.length > 2 && w.filter((x) => r.words.has(x)).length / w.length > 0.7);
}
function hear(row, text, lang) {
  const i = recent.findIndex((x) => x.row === row);
  if (i >= 0) recent.splice(i, 1);
  recent.push({ row, at: performance.now(), words: new Set(sounds(text, lang)) });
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
    leave(why = '') { gone = true; clearInterval(beat); ws.close(); room = null; history.replaceState(null, '', location.pathname); document.body.classList.remove('room'); prepare(); tell(why); },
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
        r.others = others.length; r.langs = others.map((p) => p.lang);
        prepare();
        if (others.length && !r.met) { r.met = true; $('#invite').open = false; }
        $('#people').textContent = others.length ? 'With you: ' + others.map((p) => `${p.name || 'Guest'} (${L[p.lang]?.name || p.lang})`).join(', ') : 'Nobody else is here yet. Share the link.';
      } else if (m.t === 'say' && L[m.lang]) interpret(m.text, m.lang, mine, m.settle ? 'settle' : m.draft ? 'draft' : 'done', m.from, m.name || 'Guest');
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

// ---- Picking the other language ----
const pick = $('#pick');
function relabel() {
  const l = L[theirs], b = $('#other');
  b.dataset.lang = theirs; b.lang = l.tag; b.dir = 'auto';
  b.querySelector('b').textContent = l.name;
  const hint = $('#hint span'); if (hint) { hint.textContent = l.tap; hint.lang = l.tag; }
  document.title = `English ↔ ${l.english} voice translator`;
  pick.value = theirs;
  buttons();
}
// The list, with what each one still has to download, and which ones this device can only show as words.
async function list() {
  const kept = await missing(Object.keys(L).filter((x) => files[x]?.in).flatMap((x) => [...parts(files[x].in), ...parts(files[x].out), ...parts(files[x].voice)]).concat(ENGINE)), need = new Map(kept);
  const size = (list) => list.reduce((n, [path]) => n + (need.get(path) || 0), 0);
  const all = Object.keys(L).filter((x) => files[x]?.in).sort((a, b) => L[a].english.localeCompare(L[b].english));
  pick.replaceChildren(...all.map((x) => {
    const mb = Math.round(size([...parts(files[x].in), ...parts(files[x].out), ...(usable(x) || !files[x].voice ? [] : [...parts(files[x].voice), ...ENGINE])]) / 1e6);
    if (x === theirs) return new Option(L[x].name, x); // short, because this is what shows when the list is closed
    return new Option([`${L[x].name} · ${L[x].english}`, speaks(x) ? '' : 'words only', mb ? mb + ' MB' : ''].filter(Boolean).join(' · '), x);
  }));
  pick.value = theirs;
}
pick.onchange = () => {
  if (talking) stop(true);
  if (mine === theirs) mine = pick.value;
  // One other language at a time is enough for a phone's memory.
  if (!room) for (const x of Object.keys(engines)) if (x !== pick.value) { engines[x].end(); delete engines[x]; delete models[x + 'en']; delete models['en' + x]; }
  for (const x of Object.keys(bundled)) if (x !== 'en' && x !== pick.value) { bundled[x].then((tts) => tts.end(), () => {}); delete bundled[x]; }
  theirs = localStorage.translatorLanguage = pick.value;
  relabel(); list(); room?.me(); prepare();
};

// ---- Start fetching everything as soon as the page opens ----
const voices = (async () => {
  if (globalThis.speechSynthesis && !speechSynthesis.getVoices().length) await new Promise((r) => { speechSynthesis.onvoiceschanged = r; setTimeout(r, 1000); });
})();
let turn = 0;
async function prepare() {
  const now = ++turn, want = [], add = (from, to) => { for (const x of legs(from, to)) want.push(['leg', ...x]); };
  await voices;
  // In a room this device only needs the others' languages turned into its own.
  if (room?.langs?.length) for (const x of new Set(room.langs)) { if (L[x]) add(x, mine); } else { add(mine, other(mine)); add(other(mine), mine); }
  const say = room?.langs?.length ? mine : theirs; // English always has a voice somewhere, so its own is only fetched if needed
  if (!usable(say) && files[say]?.voice && (say !== 'en')) want.splice(room || mine !== 'en' ? want.length : 1, 0, ['voice', say]);
  const run = ([what, a, b]) => (what === 'leg' ? leg(a, b) : loadVoice(a));
  const need = await missing(want.flatMap(([what, a, b]) => (what === 'leg' ? parts(a === 'en' ? files[b].out : files[a].in) : [...parts(files[a].voice), ...ENGINE])));
  if (now !== turn) return;
  try {
    if (need.length) {
      wanted.clear(); about = L[theirs].english;
      for (const [path, size] of need) wanted.set(path, [0, size]);
      showProgress();
      navigator.storage?.persist?.(); // ask the browser not to throw the downloads away
      for (const x of want) { await run(x); if (now !== turn) return; } // what is needed first comes first
      finished(); list();
    } else await Promise.all(want.map(run)); // all here: start everything side by side
    window.dispatchEvent(new Event('ready'));
  } catch (e) { console.error(e); if (now === turn) tell('Something didn’t download. Check the connection and reload the page.'); }
}
relabel();
prepare();
voices.then(list);
cache().then((c) => { for (const old of ['voice/jirka.onnx', 'voice/alba.onnx', 'voice/ort-wasm-simd-threaded.wasm', 'models/encs-lex.bin', 'models/csen-lex.bin']) c?.delete(address(old)); }); // from earlier versions
window.translatorTest = { said, translate, get picked() { return theirs; }, async sound(text, lang) { const s = make(await loadVoice(lang), text, 1); while (!s.ready) await sleep(20); return s; } };
