// Decides what can be said aloud while someone is still talking.
import L from './languages.js';

// Words of a text. Chinese, Japanese and Thai don't put spaces between them, so the browser finds them.
const finders = {};
export function split(text, lang) {
  if (!L[lang]?.dense) return text.split(/\s+/).filter(Boolean);
  if (!('Segmenter' in Intl)) return [...text];
  finders[lang] ??= new Intl.Segmenter(L[lang].tag, { granularity: 'word' });
  return [...finders[lang].segment(text)].map((s) => s.segment);
}
export const glue = (words, lang) => words.join(L[lang]?.dense ? '' : ' ');

// What helps with each language, made from its word lists the first time it is used.
const rules = {};
const rule = (lang) => (rules[lang] ??= (() => {
  const { open = '', hello, ask, end = '.?' } = L[lang] || {}, [joining, rest = ''] = open.split('|').map((x) => x.split(' ').filter(Boolean));
  return {
    end, joins: new Set(joining), opens: new Set([...joining, ...rest]),
    hello: hello && new RegExp(`^(?:${hello})[, ]+(?=\\p{L})`, 'iu'), ask: ask && new RegExp(ask, 'iu'),
  };
})());
// A word that joins on a new part: where a sentence that goes on and on can be cut.
export const joins = (word, lang) => rule(lang).joins.has(word.toLowerCase());

// Recognised speech has no capitals, commas or question marks, and the models translate better with them.
export function tidy(text, lang) {
  text = text.trim();
  const { hello, ask, end } = rule(lang);
  if (/[.!?…。！？।۔؟]$/.test(text)) return text;
  const hi = hello && text.match(hello)?.[0].replace(/[, ]+$/, ''), rest = hi ? text.slice(hi.length).replace(/^[, ]+/, '') : text;
  return ((hi ? hi + (/^[؀-ۿ]/.test(hi) ? '، ' : ', ') : '') + rest).replace(/^\p{L}/u, (c) => c.toUpperCase()) + (ask?.test(rest) ? end[1] : end[0]).trim();
}

const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const leads = (a, b) => a.length <= b.length && a.every((w, i) => bare(w) === bare(b[i]));

// One sentence as it grows. A part is said once its translation is also the start of the translation of
// everything heard so far, because then the words that followed haven't changed it.
export class Interpreter {
  constructor(from, to, translate, { say, show }) { Object.assign(this, { from, to, translate, say, show, base: 0, cut: 0, said: [], newest: 0, chain: Promise.resolve() }); }

  // how: 'draft' while they talk, 'settle' to say everything so far though more may come, 'done' at the end
  update(text, how) {
    const n = ++this.newest;
    return (this.chain = this.chain.then(() => (how !== 'draft' || n === this.newest) && this.step(split(text, this.from), how)));
  }

  async words(src, end) {
    let text = tidy(glue(src, this.from), this.from);
    if (end) text = text.replace(/[.?。？।۔؟;]$/, end); // the end of a sentence isn't a question just because of its own first word
    return split(await this.translate(text), this.to);
  }

  async step(src, how) {
    const done = how === 'done', whole = await this.words(src), text = (w) => glue(w, this.to);
    const end = src.length && tidy(glue(src, this.from), this.from).match(/[.?。？।۔؟;]$/)?.[0];
    let all = this.base ? await this.words(src.slice(this.base), end) : whole;
    if (!leads(this.said, all)) { // later words changed what was already said: go on from there on its own
      this.base = this.cut; this.said = [];
      if (this.cut >= src.length) return this.show(text(whole), '', done);
      all = await this.words(src.slice(this.base), end);
    }
    const paint = () => { const n = Math.max(0, whole.length - all.length + this.said.length); this.show(text(whole.slice(0, n)), text(whole.slice(n)), done); };
    if (how !== 'draft') {
      const rest = all.slice(this.said.length);
      if (rest.some(bare)) this.say(text(rest), true);
      this.said = all; this.cut = src.length;
      return paint();
    }
    paint();
    const fresh = src.length - this.cut, { opens } = rule(this.from);
    for (let i = src.length - 2, tries = 0; i >= this.cut + 3 && tries < 5; i--) {
      if (!opens.has(bare(src[i])) && !(fresh > 12 && i < src.length - 3)) continue;
      tries++;
      const part = await this.words(src.slice(this.base, i), end);
      while (part.length && !bare(part.at(-1))) part.pop(); // closing punctuation that stands on its own
      if (part.length < this.said.length + 2 || !leads(part, all) || !leads(this.said, part)) continue;
      this.say(text(part.slice(this.said.length)).replace(/[.!?…,;。？！،]+$/, '') + (L[this.to].dense ? '' : ','), false);
      this.said = part; this.cut = i;
      return paint();
    }
  }
}
