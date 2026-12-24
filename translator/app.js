// English <-> Czech voice translator.
// Speech in: the browser's own recognition. Translation: Firefox's Bergamot models, on this device.
// Speech out: the device's own voice, or a downloaded one where it has none or its own stays silent.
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

// Recognised speech has no capitals, commas or question marks, and the models translate better with them.
const greeting = {
  en: /^(hello|hi|hey|good (?:morning|afternoon|evening|day)|excuse me|sorry|thanks|thank you)[, ]+(?=\p{L})/iu,
  cs: /^(dobrý (?:den|večer)|dobré (?:ráno|odpoledne)|ahoj|čau|promiňte|prosím vás|prosím|děkuji|díky)[, ]+(?=\p{L})/iu,
};
const question = {
  en: /^(what|where|when|who|why|how|which|whose|is|are|am|do|does|did|can|could|would|will|shall|should|have|has|was|were|may)\b/i,
  cs: /^(kdo|co|kde|kdy|kam|odkud|jak|jaký|jaká|jaké|proč|kolik|který|která|které|čí|můžete|můžeš|mohu|můžu|máte|máš|chcete|chceš|víte|víš|jste|jsi|je to|znáte|umíte)(?=\s|$)/i,
};
const tidy = (text, lang) => {
  text = text.trim();
  if (/[.!?…]$/.test(text)) return text;
  const hello = text.match(greeting[lang])?.[1] || '', rest = hello ? text.slice(hello.length).replace(/^[, ]+/, '') : text;
  return (hello ? hello + ', ' + rest : rest).replace(/^\p{L}/u, (c) => c.toUpperCase()) + (question[lang].test(rest) ? '?' : '.');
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
// Voices that come with this page, for a language the device has no voice for, or whose voice won't speak.
const planned = new Set(); // voices counted in the download total from the start
const files = { cs: ['voice.json', 'espeak-cs.data', 'jirka.onnx'], en: ['voice-en.json', 'espeak-en.data', 'alba.onnx'] };
const bundled = {}, silent = {};
const loadVoice = (lang) => (bundled[lang] ??= (async () => {
  if (!planned.has(lang)) { planned.add(lang); total += 20; }
  const tts = worker('voice/tts-worker.js', { type: 'module' });
  const [voice, espeak, model] = await Promise.all(files[lang].map((f) => get('voice/' + f)));
  await tts({ load: { voice: JSON.parse(new TextDecoder().decode(voice)), espeak, model } }, [model]);
  return tts;
})().catch((e) => { delete bundled[lang]; throw e; }));

async function playSound({ pcm, rate }) {
  if (audio.state !== 'running') await Promise.race([audio.resume(), sleep(1000)]);
  if (audio.state !== 'running') throw new Error('sound is blocked');
  const buffer = audio.createBuffer(1, pcm.length, rate), node = audio.createBufferSource();
  buffer.copyToChannel(pcm, 0);
  node.buffer = buffer; node.connect(audio.destination);
  await new Promise((done) => { node.onended = done; node.start(); mark('sound'); });
}

function deviceSay(text, lang, voice) {
  return new Promise((done, fail) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice.lang.replace('_', '-'); u.voice = voice;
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

// Gets the sound ready straight away and returns a function that plays it.
function prepare(text, lang, draft) {
  const usable = () => !silent[lang] && deviceVoice(lang);
  const ready = usable() ? null : loadVoice(lang).then((tts) => tts({ text, draft }));
  ready?.catch(() => {});
  return async () => {
    if (ready) return playSound(await ready.catch(async () => (await loadVoice(lang))({ text }))); // a skipped draft is made again
    if (usable()) try { return await deviceSay(text, lang, usable()); } catch (e) { console.warn(e); silent[lang] = true; }
    tell('This device’s own voice didn’t speak. Getting another one…');
    await playSound(await (await loadVoice(lang))({ text }));
    tell('');
  };
}

const queue = [];
let playing = false, waiting = 0;
async function play(force) {
  if (playing || (heard && !force) || !queue.length) return; // never talk over someone who is mid-sentence
  playing = true;
  await pauseMic(); // so the page doesn't hear itself, and phones let go of the microphone and play sound
  if ('audioSession' in navigator) navigator.audioSession.type = 'playback'; // iPhones stay silent otherwise
  while (queue.length) {
    const { row, say } = queue.shift();
    row.classList.add('speaking');
    try { await say(); row.classList.remove('silent'); } catch (e) { console.warn(e); row.classList.add('silent'); tell('No sound for that one. Tap the words to try again.'); }
    row.classList.remove('speaking');
  }
  if ('audioSession' in navigator) navigator.audioSession.type = 'auto';
  playing = false;
  if (talking) listen(); else buttons();
}
// Tap any translation to hear it again.
function replayable(row, text, lang) {
  const out = row.querySelector('.out');
  out.onclick = () => { queue.push({ row, say: prepare(text, lang) }); play(true); };
}

// ---- One phrase: translate it, show it, say it ----
const times = {};
const mark = (what) => { times[what] = performance.now(); if (what === 'sound') window.dispatchEvent(new CustomEvent('spoken', { detail: { ...times } })); };
let mine = /^cs/.test(navigator.language) ? 'cs' : 'en'; // the language of whoever holds this device
const drafts = {};

// Translates a phrase and starts on its sound. Called early with a draft, while the speaker may still go on.
function work(who, text, from, to, draft) {
  text = tidy(text, from);
  const key = from + to + text;
  if (drafts[who]?.key === key) return drafts[who].result;
  const result = (async () => {
    const out = from === to ? text : await translate(text, from);
    return { text, out, say: tapped ? prepare(out, to, draft) : null };
  })();
  result.catch(() => {});
  if (draft) drafts[who] = { key, result };
  return result;
}

function row(from, small, big, to) {
  $('#hint')?.remove();
  const el = document.createElement('div');
  el.className = 'msg ' + from;
  for (const [cls, text, lang] of [['src', small, from], ['out', big, to]]) {
    const p = document.createElement('p');
    p.className = cls; p.textContent = text; p.lang = lang;
    el.append(p);
  }
  const log = $('#log'); log.append(el); log.scrollTop = log.scrollHeight;
  return el;
}

let order = Promise.resolve();
function phrase(text, from, to = other[from], who = 'me', name = '') {
  mark('phrase');
  const result = work(who, text, from, to), label = name ? name + ': ' : '';
  delete drafts[who];
  const el = row(from, label + tidy(text, from), '…', to), out = el.querySelector('.out');
  waiting++;
  order = order.then(async () => {
    try {
      const r = await result;
      if (from === to) { el.querySelector('.src').textContent = name; }
      out.textContent = r.out;
      mark('translated');
      $('#log').scrollTop = $('#log').scrollHeight;
      replayable(el, r.out, to);
      if (r.say) queue.push({ row: el, say: r.say });
    } catch (e) { console.error(e); out.textContent = '⚠'; tell('Could not translate that. Check the connection and try again.'); }
    waiting--;
    play();
    if (!playing && !rec && talking) listen();
  });
}

// What this device's own speaker said: into the room if there is one, otherwise straight to the other language.
function said(text, lang, draft) {
  if (!room?.others) return draft ? work('me', text, lang, other[lang], true) : phrase(text, lang);
  if (echo(text)) return;
  room.send({ t: 'say', text, lang, draft });
  if (!draft) row(lang, room.name || 'You', tidy(text, lang), lang);
}

// ---- Speech in ----
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const android = /Android/.test(navigator.userAgent), phone = android || /iPhone|iPad/.test(navigator.userAgent);
const PAUSE = 900; // ms without new words before asking recognition to finish the phrase
const DRAFT = 350; // ms without new words before the translation and voice are made ready
const joins = /^(and|but|because|so|then|a|ale|protože|takže|pak|potom)$/i;
let talking = null, rec = null, heard = '', used = 0, timer, early, tapped = false;

function listen() {
  pauseMic();
  const r = rec = new Recognition(), lang = talking;
  r.lang = lang === 'cs' ? 'cs-CZ' : 'en-AU';
  r.continuous = !android; // Android repeats itself in continuous mode
  r.interimResults = true;
  used = 0;
  let send = () => {};
  r.onresult = (e) => {
    if (r !== rec) return;
    const all = [...e.results].map((x) => x[0].transcript).join(' ').trim().split(/\s+/).filter(Boolean);
    send = (upTo = all.length) => { const t = all.slice(used, upTo).join(' '); used = upTo; heard = all.slice(used).join(' '); show(heard); if (t) said(t, lang); };
    clearTimeout(timer); clearTimeout(early);
    if (e.results[e.results.length - 1].isFinal) return send();
    // Someone talking on without a pause: hand over the first part at a joining word.
    if (all.length - used > 16) {
      const cut = all.findLastIndex((w, i) => i > used + 6 && i < all.length - 4 && joins.test(w));
      if (cut > 0) send(cut);
    }
    heard = all.slice(used).join(' ');
    show(heard);
    if (!heard) return;
    early = setTimeout(() => said(heard, lang, true), DRAFT);
    // Recognition can run a second or more behind the voice, so stopping it, which makes it hand over
    // everything it has heard, is what keeps the end of a sentence. It starts again straight after.
    timer = setTimeout(() => { r.stop(); timer = setTimeout(() => { send(); if (r === rec) r.abort(); }, 2000); }, PAUSE);
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { stop(true); tell('Please allow the microphone for this page, then tap again.'); }
    else if (e.error === 'network') { stop(true); tell('Speech recognition needs an internet connection. Tap to try again.'); }
    else if (e.error === 'audio-capture') { stop(true); tell('No microphone found.'); }
  };
  const began = performance.now();
  r.onend = () => {
    if (r !== rec) return;
    clearTimeout(timer); clearTimeout(early);
    if (heard) send();
    if (waiting) { rec = null; return; } // something is about to be spoken: stay off the microphone until then
    const again = () => { if (r === rec && talking && !playing) listen(); };
    if (performance.now() - began > 1000) again(); else setTimeout(again, 500); // don't spin if it keeps failing
  };
  try { r.start(window.testTrack); } catch (e) { console.warn(e); }
  buttons();
}
function pauseMic() {
  clearTimeout(timer); clearTimeout(early);
  heard = ''; show('');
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
  pauseMic();
  if (t) said(t, lang);
  play();
}
const show = (t) => { $('#live').hidden = !t; $('#live').textContent = t; };
function buttons() {
  for (const b of document.querySelectorAll('#talk button')) {
    const on = b.dataset.lang === talking, w = words[b.dataset.lang];
    b.setAttribute('aria-pressed', on); b.classList.toggle('paused', on && playing);
    b.querySelector('small').textContent = !on ? w.idle : playing ? w.wait : w.on;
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
  if (!playing) listen(); else buttons();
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
const hear = (text) => { recent.push({ at: performance.now(), words: new Set(text.toLowerCase().match(/\p{L}+/gu)) }); if (recent.length > 8) recent.shift(); };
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
      } else if (m.t === 'say') {
        if (m.draft) return void work(m.from, m.text, m.lang, mine, true);
        work(m.from, m.text, m.lang, mine, true).then((x) => hear(x.out), () => {});
        phrase(m.text, m.lang, mine, m.from, m.name || 'Guest');
      }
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
  total += needsVoice ? 60 : 41;
  if (needsVoice) planned.add('cs');
  // In a room this device only needs the other language turned into its own.
  const first = room ? other[mine] : mine;
  try {
    await loadModel(first);
    if (needsVoice && first === 'en') await loadVoice('cs'); // an English speaker needs the Czech voice first
    await loadModel(other[first]);
    if (needsVoice) await loadVoice('cs');
    if ($('#status').textContent.startsWith('Getting ready')) tell('Ready');
    window.dispatchEvent(new Event('ready'));
  } catch (e) { console.error(e); tell('Something didn’t download. Check the connection and reload the page.'); }
})();
window.translatorTest = { said };
