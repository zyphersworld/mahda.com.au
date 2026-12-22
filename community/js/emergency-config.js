// Town-scalable emergency regions for the Community Map.
// Add a Victorian town or district by appending one object to REGIONS.
// Other states can follow later with the same shape: bbox, fireDistrict,
// place names, official radio HLS + fallback, scanner and local stations.

export const FEED_PRIMARY = 'https://emergency.vic.gov.au/public/events-geojson.json';
export const FEED_FALLBACK = 'https://emergency.vic.gov.au/public/osom-geojson.json';
export const POLL_MS = 60000;
export const STALE_MS = 180000;
export const VICEMERGENCY_HOME = 'https://www.emergency.vic.gov.au/';
export const VICEMERGENCY_FEED_NOTICE = 'https://www.emv.vic.gov.au/responsibilities/victorias-warning-system/emergency-data';
export const HLS_JS_SRC = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js';
export const MELBOURNE_TZ = 'Australia/Melbourne';

export const HOTLINES = [
  { id: 'triple-zero', label: 'Triple Zero', display: '000', tel: '000' },
  { id: 'vicemergency', label: 'VicEmergency Hotline', display: '1800 226 226', tel: '1800226226' },
  { id: 'tis', label: 'Translating & Interpreting', display: '131 450', tel: '131450' },
  { id: 'nrs', label: 'National Relay Service', display: '1800 555 677', tel: '1800555677' },
];

export const VIC_BBOX = [140.96, -39.14, 149.98, -33.98];

// CFA fire districts keyed by Community Map LGA name.
export const VIC_LGA_FIRE_DISTRICT = {
  Alpine: 'North East',
  Ararat: 'Wimmera',
  Ballarat: 'Central',
  Banyule: 'Central',
  'Bass Coast': 'West and South Gippsland',
  'Baw Baw': 'West and South Gippsland',
  Bayside: 'Central',
  Benalla: 'North East',
  Boroondara: 'Central',
  Brimbank: 'Central',
  Buloke: 'Mallee',
  Campaspe: 'Northern Country',
  Cardinia: 'Central',
  Casey: 'Central',
  'Central Goldfields': 'North Central',
  'Colac Otway': 'South West',
  Corangamite: 'South West',
  Darebin: 'Central',
  'East Gippsland': 'East Gippsland',
  Frankston: 'Central',
  Gannawarra: 'Northern Country',
  'Glen Eira': 'Central',
  Glenelg: 'South West',
  'Golden Plains': 'Central',
  'Greater Bendigo': 'North Central',
  'Greater Dandenong': 'Central',
  'Greater Geelong': 'Central',
  'Greater Shepparton': 'Northern Country',
  Hepburn: 'Central',
  Hindmarsh: 'Wimmera',
  'Hobsons Bay': 'Central',
  Horsham: 'Wimmera',
  Hume: 'Central',
  Indigo: 'North East',
  Kingston: 'Central',
  Knox: 'Central',
  Latrobe: 'West and South Gippsland',
  Loddon: 'North Central',
  'Macedon Ranges': 'North Central',
  Manningham: 'Central',
  Mansfield: 'North East',
  Maribyrnong: 'Central',
  Maroondah: 'Central',
  Melbourne: 'Central',
  Melton: 'Central',
  'Merri-bek': 'Central',
  Mildura: 'Mallee',
  Mitchell: 'North Central',
  Moira: 'Northern Country',
  Monash: 'Central',
  'Moonee Valley': 'Central',
  Moorabool: 'Central',
  'Mornington Peninsula': 'Central',
  'Mount Alexander': 'North Central',
  Moyne: 'South West',
  Murrindindi: 'North Central',
  Nillumbik: 'Central',
  'Northern Grampians': 'Wimmera',
  'Port Phillip': 'Central',
  Pyrenees: 'Central',
  Queenscliffe: 'Central',
  'South Gippsland': 'West and South Gippsland',
  'Southern Grampians': 'South West',
  Stonnington: 'Central',
  Strathbogie: 'North East',
  'Surf Coast': 'Central',
  'Swan Hill': 'Mallee',
  Towong: 'North East',
  Wangaratta: 'North East',
  Warrnambool: 'South West',
  Wellington: 'West and South Gippsland',
  'West Wimmera': 'Wimmera',
  Whitehorse: 'Central',
  Whittlesea: 'Central',
  Wodonga: 'North East',
  Wyndham: 'Central',
  Yarra: 'Central',
  'Yarra Ranges': 'Central',
  Yarriambiack: 'Wimmera',
};

const SW_RADIO = {
  abcName: 'ABC South West Victoria',
  abcHls: 'https://streaming.abc-cdn.net.au/audio/hls/localsouthwestvic.m3u8?source=web',
  abcFallback: 'https://www.abc.net.au/listen/live/southwestvic',
  abcNote: 'Official emergency broadcaster · 1602 AM / 94.1 FM',
};

export const REGIONS = [
  {
    id: 'sw-vic',
    name: 'South-West Vic',
    state: 'VIC',
    fireDistrict: 'South West',
    bbox: [140.96, -38.78, 143.66, -37.08],
    lgas: ['Warrnambool', 'Moyne', 'Corangamite', 'Glenelg', 'Southern Grampians'],
    places: [
      'Warrnambool', 'Moyne', 'Woolsthorpe', 'Koroit', 'Kirkstall', 'Winslow',
      'Port Fairy', 'Hamilton', 'Glenelg', 'Corangamite', 'Southern Grampians',
      'Portland', 'Casterton', 'Camperdown', 'Terang', 'Mortlake', 'Macarthur',
      'Heywood', 'Myamyn', 'Mailors Flat', 'Southern Cross', 'Yarpturk',
      'Allansford', 'Dennington', 'Dunkeld', 'Penshurst', 'Coleraine', 'Merino',
      'Casterton', 'Dartmoor', 'Port Fairy', 'Peterborough', 'Timboon',
    ],
    radio: SW_RADIO,
    links: [
      { id: 'scanner', label: 'CFA District 5 Scanner — Broadcastify', href: 'https://www.broadcastify.com/listen/feed/43710' },
      { id: '3yb', label: '3YB FM', href: 'https://3ybfm.com.au/' },
      { id: 'coast', label: 'Coast FM', href: 'https://coast.com.au/' },
      { id: 'vicemergency', label: 'VicEmergency', href: VICEMERGENCY_HOME },
    ],
  },
  {
    id: 'vic',
    name: 'All Victoria',
    state: 'VIC',
    fireDistrict: '',
    bbox: VIC_BBOX,
    lgas: [],
    places: [],
    radio: {
      abcName: 'ABC South West Victoria',
      abcHls: SW_RADIO.abcHls,
      abcFallback: 'https://www.abc.net.au/listen/live',
      abcNote: 'ABC Local Radio is the official emergency broadcaster. South West Vic stream shown; open ABC Listen for other districts.',
    },
    links: [
      { id: 'vicemergency', label: 'VicEmergency', href: VICEMERGENCY_HOME },
      { id: 'abc-listen', label: 'ABC Listen', href: 'https://www.abc.net.au/listen' },
    ],
  },
];

export const DEFAULT_REGION_ID = 'sw-vic';
export const DEFAULT_SCOPE = 'map'; // follows the shire chosen on the map, else the default region

export const regionById = (id) => REGIONS.find((r) => r.id === id) || REGIONS[0];

export function fireDistrictForLga(lga) {
  return VIC_LGA_FIRE_DISTRICT[lga] || '';
}

export function regionForLga(lga) {
  if (!lga) return null;
  return REGIONS.find((r) => r.lgas && r.lgas.includes(lga)) || null;
}

export function fireDistrictsForScope(scope) {
  if (!scope) return ['South West'];
  if (scope.kind === 'vic') return Object.keys((scope.fdrDistricts) || {}).length
    ? scope.fdrDistricts
    : ['South West', 'Central', 'North Central', 'Northern Country', 'Mallee', 'Wimmera', 'North East', 'East Gippsland', 'West and South Gippsland'];
  if (scope.kind === 'map') {
    if (scope.lga) {
      const d = fireDistrictForLga(scope.lga);
      return d ? [d] : [];
    }
    if (scope.region && scope.region.fireDistrict) return [scope.region.fireDistrict];
    return [];
  }
  const region = scope.region || regionById(DEFAULT_REGION_ID);
  return region.fireDistrict ? [region.fireDistrict] : [];
}
