// Radio for each area: who to listen to in an emergency.
// Buttons open each station's own website or live player. Nothing plays on this page.
// Frequencies are from Emergency Management Victoria's list of emergency
// broadcasters and the Glenelg and Southern Grampians council pages (Dec 2026).
// Where sources disagreed we left the frequency out.
//   name   station name
//   role   'emergency' (official emergency broadcaster) or 'community'
//   freq   frequencies heard in that area, or null if not confirmed
//   href   official website or live player
//   cta    button words

const ABC_HOW = 'https://www.abc.net.au/emergency/how-to-listen-to-abc-radio-in-an-emergency/101555584';
const abcSW = (freq) => ({ name: 'ABC South West Victoria', role: 'emergency', freq, href: 'https://www.abc.net.au/listen/live/southwestvic', cta: 'Listen live' });
const abcLocal = (freq) => ({ name: 'ABC Local Radio', role: 'emergency', freq, href: ABC_HOW, cta: 'Ways to listen' });
const coast = { name: 'Coast FM', role: 'emergency', freq: '95.3 FM', href: 'http://coast.com.au/', cta: 'Station website' };
const yb = { name: '3YB', role: 'emergency', freq: '94.5 FM', href: 'https://3ybfm.com.au/', cta: 'Station website' };
const way = { name: '3WAY FM', role: 'community', freq: '103.7 FM', href: 'https://3wayfm.org.au/', cta: 'Station website' };
const mixxPortland = { name: 'Mixx FM', role: 'emergency', freq: '93.7 FM', href: 'https://www.mixx889.com.au/', cta: 'Station website' };
const mixxHamilton = { name: 'Mixx FM', role: 'emergency', freq: '88.9 FM', href: 'https://www.mixx889.com.au/', cta: 'Station website' };
const haPortland = { name: '3HA', role: 'emergency', freq: '92.9 FM', href: 'https://www.3ha.com.au/', cta: 'Station website' };
const haHamilton = { name: '3HA', role: 'emergency', freq: null, href: 'https://www.3ha.com.au/', cta: 'Station website' };
const rpc = { name: '3RPC', role: 'community', freq: '99.3 FM', href: 'https://3rpcfm.org.au/', cta: 'Station website' };

const WARRNAMBOOL = [abcSW('594 AM, 774 AM or 1602 AM'), coast, yb, way];

export const RADIO = {
  koroit: WARRNAMBOOL,
  warrnambool: WARRNAMBOOL,
  'port-fairy': WARRNAMBOOL,
  allansford: WARRNAMBOOL,
  woolsthorpe: WARRNAMBOOL,
  portland: [abcSW('96.9 FM, 594 AM or 774 AM'), mixxPortland, haPortland, rpc],
  heywood: [abcSW('94.1 FM, 96.9 FM or 774 AM')],
  hamilton: [abcSW('94.1 FM, 594 AM or 774 AM'), mixxHamilton, haHamilton],
  coleraine: [abcSW('94.1 FM or 774 AM')],
  casterton: [abcSW('94.1 FM')],
  dunkeld: [abcSW(null)],
  penshurst: [abcSW(null)],
  mortlake: [abcLocal('107.9 FM, 594 AM, 774 AM or 1602 AM')],
  camperdown: [abcLocal('107.9 FM, 594 AM or 774 AM')],
  cobden: [abcLocal('107.9 FM')],
  terang: [abcLocal(null)],
  timboon: [abcLocal(null)],
  'port-campbell': [abcLocal(null)],
};

// Stations for an area id. Unknown areas (a searched town) get ABC Local Radio.
export function radioFor(id) {
  return RADIO[id] || [abcLocal(null)];
}

export const ABC_HOW_URL = ABC_HOW;
