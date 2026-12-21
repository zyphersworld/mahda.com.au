/* Cyber Watch: how much harm an incident could do to the people whose data was taken.
   Rated from the incident's "data_exposed" list in data/incidents.json, not from the
   company's losses. Plain script: sets window.cwHarm in the browser, module.exports in Node. */
(function (root) {
  'use strict';
  // First match wins, so the most harmful kinds come first.
  const RULES = [
    { level: 'high', why: 'ID document numbers', re: /passport|licen[cs]e|medicare|tax file|\btfn\b|centrelink|\bdva\b|concession number|identity document|\bid (and|numbers?|documents?)\b/ },
    { level: 'high', why: 'health information', re: /health|medical|patient|treatment|illness|injury|mobility/ },
    { level: 'high', why: 'bank, card or pay details', re: /credit card|debit card|(?<!rewards )card (numbers?|details)|security codes?|bank|trading account|super fund|salary|\bpay\b|payroll/ },
    { level: 'high', why: 'passwords', re: /password/ },
    { level: 'medium', why: 'personal contact details', re: /names?\b|e-?mail|phone|address|date of birth|birth date|personal|contact|customer (information|records?|name)|resident|visitor|student|staff|employee|patron|guest|member/ },
    { level: 'medium', why: 'account or purchase history', re: /account|order|purchase|transaction|booking|stay dates|rewards|loyalty|barcode|pass holder|ticket|user ?ids?|usernames?|ip address|gender|signature|questionnaire|insurance/ },
  ];
  const BUSINESS = /business|broker|invoice|revenue|analytics|administrative|enterprise|product|wi-?fi|correspondence|financial records|documents|servers|editorial|support tickets|search sessions|provider details|folders/;
  const OUTAGE = /ddos|outage|website compromise|service/i;

  const RANK = { high: 3, medium: 2, low: 1 };
  // One data item: the first rule that matches. Business records count as low unless they also hold a high-harm kind.
  function rateItem(d) {
    for (const r of RULES) {
      if (r.level === 'medium' && BUSINESS.test(d)) return { level: 'low', why: 'business records, not personal data' };
      if (r.re.test(d)) return r;
    }
    return { level: 'low', why: BUSINESS.test(d) ? 'business records, not personal data' : 'little personal data' };
  }

  // Returns { level: 'high'|'medium'|'low'|'unknown', why: string, claimed: boolean }
  function rate(inc) {
    const data = (inc && (inc.data_exposed || inc.data)) || [];
    const claimed = (inc && inc.status) === 'claimed';
    const items = data.map(d => String(d).toLowerCase().replace(/^claimed:\s*/, ''));
    if (!items.length) {
      if (OUTAGE.test(String((inc && inc.type) || ''))) return { level: 'low', why: 'services down, no data taken', claimed };
      return { level: 'unknown', why: 'not yet known what was taken', claimed };
    }
    let best = null;
    for (const d of items) { const r = rateItem(d); if (!best || RANK[r.level] > RANK[best.level]) best = r; }
    return { level: best.level, why: best.why, claimed };
  }
  const LABEL = { high: 'High', medium: 'Medium', low: 'Low', unknown: 'Not known yet' };
  const api = { rate, LABEL };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.cwHarm = api;
})(typeof window !== 'undefined' ? window : globalThis);
