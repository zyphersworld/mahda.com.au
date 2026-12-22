export const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT', 'ACT'];
export const STATE_NAMES = {
  NSW: 'New South Wales', VIC: 'Victoria', QLD: 'Queensland', SA: 'South Australia',
  WA: 'Western Australia', TAS: 'Tasmania', NT: 'Northern Territory', ACT: 'Australian Capital Territory',
};
export const KIND_LABEL = {
  city: 'City', town: 'Town', village: 'Village', suburb: 'Suburb', neighbourhood: 'Neighbourhood',
  lga: 'Local government area', district: 'District', territory: 'Territory',
};
export const PIN_CATS = ['Emergency', 'Support lines', 'Housing', 'Health', 'Mental health', 'Libraries & learning', 'Community houses', 'Service clubs', 'Food relief', 'Government services', 'Council services'];
export const CAT_STYLE = {
  Emergency: { color: '#c44858', mark: 'Em', icon: 'siren' },
  'Support lines': { color: '#c4842a', mark: 'Su', icon: 'phone' },
  Housing: { color: '#8d5470', mark: 'Ho', icon: 'house' },
  Health: { color: '#b23d62', mark: 'He', icon: 'cross' },
  'Mental health': { color: '#7a56c2', mark: 'Mh', icon: 'heart' },
  'Libraries & learning': { color: '#2b74b8', mark: 'Li', icon: 'book' },
  'Community houses': { color: '#6a4c96', mark: 'Ch', icon: 'people' },
  'Service clubs': { color: '#4e8a38', mark: 'Sc', icon: 'ribbon' },
  'Food relief': { color: '#b56a28', mark: 'Fr', icon: 'bowl' },
  'Government services': { color: '#3f6294', mark: 'Gv', icon: 'columns' },
  'Council services': { color: '#1f8a5c', mark: 'Co', icon: 'hall' },
};
export const AMENITY_GROUPS = [
  { id: 'essentials', title: 'Essentials', note: 'From zoom 11.', layers: [
    { id: 'toilets', label: 'Public toilets', color: '#4d6c78', mark: 'WC', icon: 'toilet', on: true },
    { id: 'water', label: 'Drinking water', color: '#2f7388', mark: 'W', icon: 'drop', on: false },
    { id: 'defib', label: 'Defibrillators', color: '#a85d68', mark: '+', icon: 'pulse', on: true },
  ] },
  { id: 'transport', title: 'Transport and fuel', note: 'From zoom 11.', layers: [
    { id: 'fuel', label: 'Petrol stations', color: '#8a7040', mark: 'F', icon: 'fuel', on: false },
    { id: 'ev', label: 'EV charging', color: '#2f7a5c', mark: 'E', icon: 'plug', on: false },
    { id: 'dump', label: 'Dump points', color: '#6e6248', mark: 'D', icon: 'dump', on: false },
  ] },
  { id: 'health', title: 'Health and safety', note: 'From zoom 11.', layers: [
    { id: 'pharmacy', label: 'Pharmacies', color: '#3d6e62', mark: 'Rx', icon: 'rx', on: false },
    { id: 'hospital', label: 'Hospitals and urgent care', color: '#8d5560', mark: 'H', icon: 'cross', on: false },
    { id: 'police', label: 'Police', color: '#3a5878', mark: 'Po', icon: 'shield', on: false },
    { id: 'fire', label: 'Fire stations', color: '#8a5638', mark: 'Fi', icon: 'flame', on: false },
    { id: 'ambulance', label: 'Ambulance', color: '#7a5054', mark: 'A', icon: 'ambulance', on: false },
    { id: 'evac', label: 'Evacuation centres', color: '#8a6234', mark: 'Ev', icon: 'shelter', on: false },
  ] },
  { id: 'community', title: 'Community and services', note: 'From zoom 11.', layers: [
    { id: 'library', label: 'Libraries', color: '#45627a', mark: 'L', icon: 'book', on: false },
    { id: 'centre', label: 'Community centres', color: '#5e5278', mark: 'C', icon: 'people', on: false },
    { id: 'post', label: 'Post offices', color: '#7a5840', mark: 'P', icon: 'post', on: false },
    { id: 'playground', label: 'Playgrounds', color: '#4a7044', mark: 'Pl', icon: 'play', on: false },
    { id: 'picnic', label: 'BBQs and picnic shelters', color: '#746438', mark: 'B', icon: 'bbq', on: false },
    { id: 'wifi', label: 'Free public Wi-Fi', color: '#3e6880', mark: 'Wi', icon: 'wifi', on: false },
  ] },
];
export const AMENITY_STYLE = Object.fromEntries(AMENITY_GROUPS.flatMap((g) => g.layers.map((l) => [l.id, l])));
export const OSM_CAT = {
  'Police station': 'Emergency', Library: 'Libraries & learning', 'Neighbourhood house': 'Community houses',
  'Community centre': 'Community houses', 'Community hall': 'Community houses', "Men's shed": 'Community houses',
  'Community club': 'Community houses', 'Service club': 'Service clubs', 'Food relief': 'Food relief',
  'Support service': 'Support lines', 'Council office': 'Council services',
};
export const SERVICE_FILES = { WA: 'data/services-wa.json', TAS: 'data/services-tas.json', NT: 'data/services-nt.json', ACT: 'data/act-contacts.json' };
export const PROJ_K = Math.cos((26 * Math.PI) / 180) * 20;
export const LAYER_STORE = 'mahda.map.layers';
export const THEME_STORE = 'mahda.theme';
export const GLOW_STORE = 'mahda.glow';
// Scroll-wheel and trackpad zoom speed: pixels of scrolling per zoom level.
// Bigger is gentler. Leaflet's own default is 60, which felt jumpy.
export const WHEEL_STORE = 'mahda.zoomSpeed';
export const ZOOM_SPEEDS = [
  { id: 'slow', name: 'Slow', px: 220 },
  { id: 'normal', name: 'Normal', px: 130 },
  { id: 'fast', name: 'Fast', px: 70 },
];
export const HELP_STORE = 'mahda.map.helpSeen';
export const GROUP_STORE = 'mahda.map.groups';
export const DRAWER_STORE = 'mahda.drawer';
export const PIN_TAG_STORE = 'mahda.map.pinTags';
// Live emergencies on the map (dots, areas, alerts tab). Off unless the visitor turns them on.
export const EMERG_STORE = 'mahda.map.emergencies';
/** Zoom at which the shire under the map centre becomes the active place. */
export const SHIRE_ZOOM = 9;

export const norm = (s) => String(s || '').toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/\([^)]*\)/g, ' ')
  .replace(/[/–—-]/g, ' ')
  .replace(/\b(shire|council|city|municipality|municipal|borough|regional|lga|the|of)\b/g, ' ')
  .replace(/\bcbd\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeUrl = (u) => {
  const s = String(u || '').trim();
  return /^https?:\/\//i.test(s) && !/[\s"'<>]/.test(s) ? s : '';
};
export const telHref = (p) => 'tel:' + String(p).replace(/[^\d+]/g, '');
export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const osmUrl = (id) => {
  const kind = { n: 'node', w: 'way', r: 'relation' }[String(id || '')[0]];
  return kind ? `https://www.openstreetmap.org/${kind}/${String(id).slice(1)}` : '';
};
export const xyToLatLng = (x, y) => ({ lat: -9.5 - y / 20, lng: x / PROJ_K + 112.5 });
export const inAu = (lat, lng) => lat >= -45 && lat <= -9 && lng >= 110 && lng <= 160;
export function haversine(aLat, aLng, bLat, bLng) {
  const p = Math.PI / 180;
  const dLat = (bLat - aLat) * p;
  const dLng = (bLng - aLng) * p;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * p) * Math.cos(bLat * p) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(s)));
}
/** Short category words for pin name tags and layer buttons, at most 13
 *  characters so they fit under a pin and on a phone-width button. */
export const PIN_TAG = {
  Emergency: 'Emergency', 'Support lines': 'Support line', Housing: 'Housing', Health: 'Health',
  'Mental health': 'Mental health', 'Libraries & learning': 'Library', 'Community houses': 'Community',
  'Service clubs': 'Service club', 'Food relief': 'Food relief', 'Government services': 'Government',
  'Council services': 'Council',
  toilets: 'Toilets', water: 'Water', defib: 'Defib', fuel: 'Fuel', ev: 'EV charging', dump: 'Dump point',
  pharmacy: 'Pharmacy', hospital: 'Hospital', police: 'Police', fire: 'Fire station', ambulance: 'Ambulance',
  evac: 'Evacuation', library: 'Library', centre: 'Community', post: 'Post office', playground: 'Playground',
  picnic: 'BBQ', wifi: 'Free Wi-Fi',
};
export const pinTag = (id) => PIN_TAG[id] || (CAT_STYLE[id] || AMENITY_STYLE[id] || {}).label || id;
export const styleOf = (id) => CAT_STYLE[id] || AMENITY_STYLE[id] || { color: '#5c6570', mark: '•', icon: 'pin', label: id };
export const isAmenity = (id) => !!AMENITY_STYLE[id];
export const defaultOn = (id) => (id === 'toilets' || id === 'defib' ? true : isAmenity(id) ? false : true);
