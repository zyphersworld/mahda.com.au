// Decides what can be said aloud while someone is still talking.

// Recognised speech has no capitals, commas or question marks, and the models translate better with them.
const greeting = {
  en: /^(hello|hi|hey|good (?:morning|afternoon|evening|day)|excuse me|sorry|thanks|thank you)[, ]+(?=\p{L})/iu,
  cs: /^(dobrý (?:den|večer)|dobré (?:ráno|odpoledne)|ahoj|čau|promiňte|prosím vás|prosím|děkuji|díky)[, ]+(?=\p{L})/iu,
};
const question = {
  en: /^((what|where|when|who|why|how|which)( (is|are|do|does|did|can|could|would|will|should|was|were|have|has|am|much|many|long|far|old|about|time|kind|one))|what's|where's|who's|how's|whose|is|are|am|do|does|did|can|could|would|will|shall|should|have you|have we|has|was|were|may)\b/i,
  cs: /^(kdo|co|kde|kdy|kam|odkud|jak|jaký|jaká|jaké|proč|kolik|který|která|které|čí|můžete|můžeš|mohu|můžu|máte|máš|chcete|chceš|víte|víš|jste|jsi|je to|znáte|umíte)(?=\s|$)/i,
};
export function tidy(text, lang) {
  text = text.trim();
  if (/[.!?…]$/.test(text)) return text;
  const hello = text.match(greeting[lang])?.[1] || '', rest = hello ? text.slice(hello.length).replace(/^[, ]+/, '') : text;
  return (hello ? hello + ', ' + rest : rest).replace(/^\p{L}/u, (c) => c.toUpperCase()) + (question[lang].test(rest) ? '?' : '.');
}

// Words that open a new part of a sentence: the best places to pause.
const opens = {
  en: new Set('and but because so then or if when while which who that where after before until since although for from with near in on at by about into'.split(' ')),
  cs: new Set('a ale protože takže pak potom nebo když až jestli zda že který která které kteří kde kdy kam po před v ve na do z ze k ke od pro u s se při o'.split(' ')),
};
const split = (t) => t.split(/\s+/).filter(Boolean);
const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const leads = (a, b) => a.length <= b.length && a.every((w, i) => bare(w) === bare(b[i]));

// One sentence as it grows. A part is said once its translation is also the start of the translation of
// everything heard so far, because then the words that followed haven't changed it.
export class Interpreter {
  constructor(from, translate, { say, show }) { Object.assign(this, { from, translate, say, show, base: 0, cut: 0, said: [], newest: 0, chain: Promise.resolve() }); }

  // how: 'draft' while they talk, 'settle' to say everything so far though more may come, 'done' at the end
  update(text, how) {
    const n = ++this.newest;
    return (this.chain = this.chain.then(() => (how !== 'draft' || n === this.newest) && this.step(split(text), how)));
  }

  async words(src, end) {
    let text = tidy(src.join(' '), this.from);
    if (end) text = text.replace(/[.?]$/, end); // the end of a sentence isn't a question just because of its own first word
    return split(await this.translate(text));
  }

  async step(src, how) {
    const done = how === 'done', whole = await this.words(src);
    const end = src.length && tidy(src.join(' '), this.from).slice(-1);
    let all = this.base ? await this.words(src.slice(this.base), end) : whole;
    if (!leads(this.said, all)) { // later words changed what was already said: go on from there on its own
      this.base = this.cut; this.said = [];
      if (this.cut >= src.length) return this.show(whole.join(' '), done, whole.length);
      all = await this.words(src.slice(this.base), end);
    }
    const paint = () => this.show(whole.join(' '), done, whole.length - all.length + this.said.length);
    if (how !== 'draft') {
      const rest = all.slice(this.said.length);
      if (rest.some(bare)) this.say(rest.join(' '), true);
      this.said = all; this.cut = src.length;
      return paint();
    }
    paint();
    const fresh = src.length - this.cut;
    for (let i = src.length - 2, tries = 0; i >= this.cut + 3 && tries < 5; i--) {
      if (!opens[this.from].has(bare(src[i])) && !(fresh > 12 && i < src.length - 3)) continue;
      tries++;
      const part = await this.words(src.slice(this.base, i), end);
      if (part.length < this.said.length + 2 || !leads(part, all) || !leads(this.said, part)) continue;
      this.say(part.slice(this.said.length).join(' ').replace(/[.!?…,;]+$/, '') + ',', false);
      this.said = part; this.cut = i;
      return paint();
    }
  }
}
