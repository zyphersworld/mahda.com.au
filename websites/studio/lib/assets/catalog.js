// Static catalog: data only. No imported HTML, arbitrary CSS, shader source or embed URL.
const records=[
 ['object-cube','3D cube','objects','A six-sided rotating dimensional cube'],
 ['object-orb','3D sphere','objects','A shaded dimensional sphere'],
 ['object-torus','3D ring','objects','A luminous orbital ring'],
 ['object-prism','3D prism','objects','A four-faced geometric crystal'],
 ['web-callout','Notice','web','A labelled note or announcement'],
 ['web-quote','Quote','web','A quote and its attribution'],
 ['web-card','Information card','web','A heading with supporting copy'],
 ['web-link','Link card','web','An explicit HTTPS link; never an embedded external page'],
 ['web-profile','Profile card','web','Profile card with editable text'],
 ['web-feature','Two-column card','web','Split card with editable text'],
 ['web-banner','Ribbon banner','web','Ribbon banner with editable text'],
 ['web-event','Event banner','web','Event banner with editable text'],
 ['web-gallery','Tile gallery','web','Tile gallery with editable text'],
 ['web-folio','Portfolio grid','web','Portfolio grid with editable text'],
 ['web-pull','Featured quote','web','Pull quote with editable text'],
 ['web-price','Price panel','web','Price panel with editable text'],
 ['web-plans','Plan comparison','web','Plan comparison with editable text'],
 ['web-enquiry','Contact request draft','web','Editable contact request draft; does not send messages'],
 ['web-signup','Email signup draft','web','Editable signup draft; does not collect emails'],
 ['web-footer','Contact footer','web','Contact footer with editable text'],
 ['web-links','Footer links','web','Footer columns with editable text'],
 ['web-rule','Line divider','web','Line divider with editable text'],
 ['web-dots','Dot divider','web','Dot divider with editable text'],
 ['web-steps','Process steps','web','Process steps with editable text'],
 ['media-image','Image','media','Your photo with a text description for accessibility'],
 ['media-audio','Audio','media','Your audio with playback controls and transcript. Import not available yet'],
 ['media-video','Video','media','Your video with playback controls and transcript. Import not available yet']
];
export const ASSET_IDS=Object.freeze(records.map(([id])=>id));
export function listAssets(category, compositionId){
 // Compositions are picker recipes, never extra asset IDs in a saved file.
 if (category === 'pieces' || category === 'tv') {
   const items = category === 'pieces' ? pieces : graphics;
   return structuredClone(compositionId === undefined ? items : items.filter(item => item.id === compositionId));
 }
 return records.filter(r=>category===undefined||r[2]===category).map(([id,label,category,description])=>({
   id, label, name:label, category, description,
   group:({web:'Web pieces',objects:'Objects',media:'Media'})[category],
   tags:[category,...label.toLowerCase().split(' ')], params:[], portable:!['media-audio','media-video'].includes(id)}));
}
const isObject=id=>id.startsWith('object-');
const isMedia=id=>id.startsWith('media-');
const max={title:300,alt:300,text:1200,href:2048,digest:64};
export const DIGEST=/^[a-f0-9]{64}$/;
export function safeHttps(value){
 if(typeof value!=='string'||!value.startsWith('https://')||value.length>2048||/[\s\\]/.test(value))return null;
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!!url.hostname?url.href:null;}catch{return null;}
}
const props=['kind','assetId','title','text','alt','href','digest','motion'];
export function validateAsset(record){
 const errors=[];
 if(!record||typeof record!=='object'||Array.isArray(record))return {ok:false,errors:['Asset must be an object']};
 for(const k of Object.keys(record))if(!props.includes(k))errors.push('Unknown asset field: '+k);
 const id=record.assetId;
 if(record.kind!=='asset'||typeof id!=='string'||!ASSET_IDS.includes(id))return {ok:false,errors:[...errors,'Unknown asset kind or ID']};
 for(const [key,limit] of Object.entries(max))if(Object.hasOwn(record,key)&&(typeof record[key]!=='string'||record[key].length>limit))errors.push('Invalid '+key);
 if(Object.hasOwn(record,'motion')&&(!isObject(id)||typeof record.motion!=='boolean'))errors.push('Motion is boolean for decorative objects only');
 if(id==='web-link'){
  if(!safeHttps(record.href))errors.push('A valid HTTPS link is required');
  if(typeof record.title!=='string'||!record.title.trim())errors.push('Link title is required');
 }else if(Object.hasOwn(record,'href'))errors.push('Only link cards accept an outgoing link');
 if(isMedia(id)){
  if(typeof record.digest!=='string'||!DIGEST.test(record.digest))errors.push('A local asset SHA-256 digest is required');
  if(id==='media-image'&&(typeof record.alt!=='string'||!record.alt.trim()))errors.push('Image alt text is required');
  if(id!=='media-image'&&(typeof record.title!=='string'||!record.title.trim()||typeof record.text!=='string'||!record.text.trim()))errors.push('Title and transcript/description required for audio or video');
 }else if(Object.hasOwn(record,'digest'))errors.push('Only media objects accept a digest');
 if(id!=='media-image'&&Object.hasOwn(record,'alt'))errors.push('Alt is for image media only');
 return {ok:!errors.length,errors};
}
// Resolver is supplied by the trusted document/editor, never by the imported layer.
// It returns same-origin static asset paths (or validated raster data URLs) and MIME.
// Same-origin object URLs are accepted only for validated raster editor previews;
// the public client output remains an approved static local path. No remote loads.
export const MEDIA_MIME=Object.freeze({
 'media-image':['image/png','image/jpeg','image/webp'],
 'media-audio':['audio/mpeg','audio/ogg','audio/wav','audio/webm'],
 'media-video':['video/mp4','video/webm','video/ogg'],
});
export function safeSource(id,result,origin){
 if(!result||typeof result!=='object'||typeof result.url!=='string'||!MEDIA_MIME[id]?.includes(result.mime))return null;
 const src=result.url;
 if(id==='media-image'&&src.startsWith('blob:')){
  try{
   const expectedOrigin=new URL(origin).origin,url=new URL(src),prefix='blob:'+expectedOrigin+'/';
   if(!['https:','http:'].includes(new URL(origin).protocol)||url.protocol!=='blob:'||url.origin!==expectedOrigin||!src.startsWith(prefix))return null;
   // URL.createObjectURL() creates an opaque UUID; never accept arbitrary paths,
   // credentials, query tokens, fragments or an external/opaque blob origin.
   return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(src.slice(prefix.length))?src:null;
  }catch{return null;}
 }
 if(id==='media-image'&&src.startsWith('data:')){
  const prefix='data:'+result.mime+';base64,';
  if(src.startsWith(prefix)&&src.length<=7_000_128&&/^[A-Za-z0-9+/]+={0,2}$/.test(src.slice(prefix.length)))return src;
  return null;
 }
 // An approved resolver can provide a local public /images or /media path only.
 // Do not accept query tokens, fragments, traversal, percent escapes, or protocol-relative URLs.
 if(!/^\/(images|media)\/[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$/.test(src)||src.includes('..')||src.includes('//'))return null;
 const ext=src.toLowerCase().split('.').pop(), expected={
  'image/png':['png'],'image/jpeg':['jpg','jpeg'],'image/webp':['webp'],
  'audio/mpeg':['mp3'],'audio/ogg':['ogg','oga'],'audio/wav':['wav'],'audio/webm':['webm'],
  'video/mp4':['mp4'],'video/webm':['webm'],'video/ogg':['ogv','ogg'],
 };
 if(!expected[result.mime]?.includes(ext))return null;
 try {const url=new URL(src,origin);return url.origin===new URL(origin).origin?url.pathname:null;}catch{return null;}
}

// Round six. Each composition is a single picker item that expands to existing
// editable layers. Keep primitive IDs separate so old .sing readers still work.
// x, y, w and h are basis points. Mirroring changes columns, never text or
// phone reading order. Centred stacks have no horizontal control.
function composition(category, id, name, group, tags, layers) {
  const asymmetric = layers.some(({ base }) => 2 * base.x + base.w !== 10000);
  return {
    category, id, name, label: name, group, tags, layers, portable: true,
    description: group + ' · ' + layers.length + ' editable layers',
    params: asymmetric
      ? [{ key: 'mirror', label: 'Swap sides', type: 'toggle', default: false, tier: 'main',
          hint: 'Swaps left and right positions. Phone reading order stays the same.' }]
      : [],
  };
}

// Original fictional web pieces.
const block = (style, title, text = '') => ({ kind: 'asset', assetId: 'web-' + style, title, text });
const layouts = {
  spread: [[500, 1600, 3650, 6800], [4350, 1600, 5150, 6800]],
  index: [[500, 800, 9000, 2200], [500, 3200, 9000, 6000]],
  ledger: [[500, 900, 9000, 4300], [500, 5400, 9000, 3700]],
  margin: [[500, 1100, 5200, 7800], [5900, 1100, 3600, 3800], [5900, 5100, 3600, 3800]],
  diptych: [[500, 2000, 4400, 6000], [5100, 2000, 4400, 6000]],
  triptych: [[400, 1900, 2900, 6200], [3550, 1900, 2900, 6200], [6700, 1900, 2900, 6200]],
};

function piece(id, name, group, tags, layout, ...blocks) {
  const layers = blocks.map((content, index) => {
    const [x, y, w, h] = layouts[layout][index];
    return { content, base: { x, y, w, h, z: index + 1 } };
  });
  return composition('pieces', id, name, group, tags, layers);
}

const pieces = [
  piece('exhibit-label', 'Museum display label', 'Exhibitions', ['gallery', 'object'], 'spread',
    block('profile', 'Vessel 07', 'Stoneware · Iron slip'),
    block('quote', 'Process notes', 'The tide line came from dipping the bowl twice.')),
  piece('darkroom-proof', 'Photo proof sheet', 'Exhibitions', ['film', 'photo'], 'margin',
    block('folio', 'Roll 04', 'Pier | Rope | Foam | Hull'),
    block('event', 'Frame 03', 'Selected print'), block('callout', 'Finish', 'Warm paper · Black edge')),
  piece('rooms-map', 'Gallery route', 'Exhibitions', ['route', 'tour'], 'index',
    block('rule', 'South wing'), block('steps', 'Walk the collection', 'Clay | Glass | Fibre')),
  piece('edition-slip', 'Book production notes', 'Exhibitions', ['book', 'print'], 'ledger',
    block('feature', 'Blue hour', 'Hand-bound in linen with a fold-out coast map.'),
    block('footer', 'Print notes', 'Two inks · Recycled stock')),
  piece('listening-wall', 'Listening display', 'Exhibitions', ['sound', 'installation'], 'triptych',
    block('profile', '01 · Wind', 'Cliff track'), block('event', '02 · Steel', 'Rail bridge'),
    block('profile', '03 · Rain', 'Tin roof')),

  piece('repair-ticket', 'Repair job card', 'Workshop', ['trade', 'repair'], 'margin',
    block('steps', 'Bench order', 'Check | Mend | Test'),
    block('event', 'Job 08', 'Desk lamp'), block('callout', 'Return', 'Keep original shade')),
  piece('material-shelf', 'Material samples', 'Workshop', ['design', 'materials'], 'index',
    block('dots', 'Material shelf'), block('gallery', 'Surface studies', 'Raw | Oiled | Waxed')),
  piece('brief-split', 'Design brief', 'Workshop', ['project', 'scope'], 'diptych',
    block('callout', 'Keep', 'The worn brass latch and the grain of the oak.'),
    block('banner', 'Change', 'Replace the heavy base with a floating frame.')),
  piece('project-gate', 'Approval steps', 'Workshop', ['process', 'review'], 'ledger',
    block('plans', 'Proof status', 'Draft | Review | Final'),
    block('feature', 'Review note', 'Check the fold against the centre line.')),
  piece('tool-roll', 'Tool checklist', 'Workshop', ['craft', 'kit'], 'spread',
    block('event', 'Bookbinding', 'Bench kit'), block('folio', 'Lay out', 'Thread | Awl | Board | Glue')),

  piece('seed-packet', 'Seed exchange', 'Community', ['garden', 'swap'], 'spread',
    block('profile', 'Snow pea', 'Seed exchange'), block('steps', 'From pod to packet', 'Dry | Sort | Label')),
  piece('access-guide', 'Accessible visit guide', 'Community', ['access', 'venue'], 'triptych',
    block('callout', 'Arrive', 'Side entry'), block('event', 'Unwind', 'Quiet room'),
    block('callout', 'Ask', 'Welcome desk')),
  piece('field-book', 'Nature survey log', 'Community', ['survey', 'field'], 'margin',
    block('folio', 'Rock pool census', 'Wrack | Crab | Snail | Kelp'),
    block('rule', 'Site 03'), block('quote', 'Field notes', 'Low tide. Still water.')),
  piece('notice-swap', 'Skills exchange', 'Community', ['skills', 'share'], 'diptych',
    block('profile', 'Offered', 'Help setting up a rain gauge.'),
    block('event', 'Wanted', 'A hand mending a torn sail.')),
  piece('club-register', 'Volunteer roster', 'Community', ['club', 'crew'], 'index',
    block('rule', 'Race night'), block('links', 'Choose a crew', 'Gate | Pits | Scoring')),

  piece('menu-flight', 'Tasting menu', 'Food and market', ['menu', 'cafe'], 'triptych',
    block('price', 'Bright', 'Lemon ice'), block('price', 'Soft', 'Pear cream'), block('price', 'Dark', 'Burnt fig')),
  piece('market-route', 'Market stall guide', 'Food and market', ['market', 'stalls'], 'ledger',
    block('gallery', 'East aisle', 'Bread | Herbs | Fruit'), block('footer', 'West gate', 'Basket return')),
  piece('brew-record', 'Coffee recipe', 'Food and market', ['coffee', 'recipe'], 'margin',
    block('steps', 'Filter notes', 'Grind | Bloom | Pour'), block('event', 'Lot 12', 'Washed'),
    block('callout', 'Finish', 'Cherry and cocoa')),
  piece('maker-origin', 'Farm story', 'Food and market', ['grower', 'farm'], 'diptych',
    block('profile', 'In the orchard', 'Windfall apples from the lower rows.'),
    block('quote', 'Preserving notes', 'Leave the skins on for a rosy finish.')),
  piece('box-contents', 'Seasonal box', 'Food and market', ['harvest', 'shop'], 'index',
    block('dots', 'First harvest'), block('gallery', 'In the box', 'Chard | Leeks | Mint')),

  piece('set-list', 'Band set list', 'Performance', ['band', 'gig'], 'ledger',
    block('links', 'Main set', 'Dunes | Drift | Jetty'), block('banner', 'Encore', 'The long way home')),
  piece('stage-pass', 'Backstage pass', 'Performance', ['crew', 'stage'], 'spread',
    block('event', 'Crew pass', 'Stage left'), block('feature', 'Load in', 'Use the marked lane behind the hall.')),
  piece('festival-pair', 'Two-stage schedule', 'Performance', ['festival', 'programme'], 'diptych',
    block('banner', 'Hall stage', 'Spoken word and strings.'), block('event', 'Garden stage', 'Brass and drums.')),
  piece('sound-cue', 'Sound cue sheet', 'Performance', ['audio', 'theatre'], 'margin',
    block('folio', 'Act two', 'Bell | Rain | Horn | Hush'),
    block('rule', 'Cue 04'), block('callout', 'Fade', 'On the final step')),
  piece('liner-notes', 'Album notes', 'Performance', ['album', 'record'], 'index',
    block('rule', 'Side B'), block('quote', 'Session book', 'Listen closely for the train passing behind the last chord.')),
];

// Original fictional broadcast graphics. Clocks show local device time.
const bug = text => ({ kind: 'bug', text });
const clock = () => ({ kind: 'clock', label: 'Local' });
const location = (status, place) => ({ kind: 'onair', status, place });
const strap = (tag, headline) => ({ kind: 'alert', tag, headline });
const guest = (tag, name, role) => ({ kind: 'guest', tag, name, role });
const crawl = (tag, news) => ({ kind: 'bulletin', tag, news });
const order = (lap, leader, next, third) => ({ kind: 'race', lap, leader, next, third });
const rundown = (now, next, later) => ({ kind: 'lineup', now, next, later });
const vote = (seat, first, second, note) => ({ kind: 'results', seat, first, second, note });
const credits = (title, names) => ({ kind: 'credits', title, names });
const quiz = (question, a, b, c, d) => ({ kind: 'quiz', question, a, b, c, d });

// Basis points. Phone stacking and reduced motion are handled by site.css.
const slots = {
  station: [500, 500, 4600, 1700], corner: [7100, 500, 2400, 1700],
  score: [500, 600, 6000, 1150], left: [500, 2400, 4300, 4900],
  right: [5200, 2400, 4300, 4900], centre: [1200, 2200, 7600, 5300],
  name: [500, 5850, 8250, 2450], ribbon: [0, 7600, 10000, 2150],
  crawl: [0, 8500, 10000, 1500], badge: [500, 7500, 4200, 2000],
};
function graphic(id, name, group, tags, parts) {
  const layers = Object.entries(parts).map(([slot, content], index) => {
    const [x, y, w, h] = slots[slot];
    return { content, base: { x, y, w, h, z: index + 1 } };
  });
  return composition('tv', id, name, group, tags, layers);
}

const graphics = [
  graphic('heat-board', 'Speedway heat board', 'Race control', ['sprintcar', 'oval'], {
    station: location('HEAT 2', 'Clay Loop'), corner: bug('LAP 6'),
    left: order('Running order', 'V12 · Red', 'S4 · Blue', 'N8 · Gold'),
    crawl: crawl('Next', 'Consolation heat · Feature race · Presentations'),
  }),
  graphic('grid-compare', 'Qualifying groups', 'Race control', ['grid', 'timing'], {
    left: order('Group A', 'V3 · 11.80', 'V7 · 11.92', 'S1 · 12.01'),
    right: order('Group B', 'N8 · 11.74', 'V5 · 11.90', 'S9 · 11.94'),
    ribbon: strap('Grid', 'Fastest from each group on the front row'),
  }),
  graphic('pit-report', 'Pit lane interview', 'Race control', ['pit', 'interview'], {
    corner: bug('PITS'), name: guest('V12', 'Crew chief', 'Chassis setup'),
    crawl: crawl('Track', 'Fresh clay on turn two · Cars forming up'),
  }),
  graphic('finish-tower', 'Podium results', 'Race control', ['finish', 'podium'], {
    corner: bug('FINAL'), centre: order('Feature finish', 'Car 12', 'Car 4', 'Car 8'),
    badge: location('RESULT', 'Official'),
  }),

  graphic('score-window', 'Match score and clock', 'Match day', ['score', 'sport'], {
    score: { kind: 'scoreboard', home: 'Bay', homeScore: '3', away: 'Hill', awayScore: '2' },
    corner: clock(), ribbon: strap('Q4', 'Last change at the south end'),
  }),
  graphic('grounds-cross', 'Match scores', 'Match day', ['clubs', 'scores'], {
    station: location('SPORT', 'Half time'),
    left: { kind: 'match', period: 'Oval one', home: 'Reef · 34', away: 'Point · 28' },
    right: { kind: 'match', period: 'Oval two', home: 'Port · 17', away: 'Ridge · 25' },
  }),
  graphic('replay-angle', 'Replay panel', 'Match day', ['camera', 'replay'], {
    station: location('REPLAY', 'Camera 3'), corner: bug('SLOW'),
    name: guest('Tactics', 'The overlap', 'Watch the right wing'),
  }),
  graphic('club-wrap', 'Club results', 'Match day', ['results', 'club'], {
    station: location('WRAP', 'Clubhouse'), right: rundown('Best plays', 'Captain', 'Votes'),
    ribbon: strap('Final', 'Bay takes the shield'),
  }),

  graphic('desk-cross', 'News handover', 'Newsroom', ['report', 'field'], {
    station: location('DESK', 'Gull Bay'), corner: clock(),
    name: guest('News', 'Harbour desk', 'Waterfront report'),
    crawl: crawl('Ahead', 'Ferry link · Market move · Weekend sport'),
  }),
  graphic('count-desk', 'Election count', 'Newsroom', ['election', 'count'], {
    corner: bug('DEMO'), left: vote('Bay', 'Coral · 52%', 'Pine · 48%', 'Half counted'),
    right: vote('Inlet', 'Pine · 51%', 'Coral · 49%', 'Early count'),
    crawl: crawl('Count', 'Illustrative figures · Two districts reporting'),
  }),
  graphic('coast-sky', 'Two-area weather', 'Newsroom', ['weather', 'forecast'], {
    station: location('SKY', 'Outlook'),
    left: { kind: 'weather', place: 'Bay', temp: '18 °C', detail: 'Sea breeze' },
    right: { kind: 'weather', place: 'Hills', temp: '14 °C', detail: 'Low cloud' },
    ribbon: strap('Evening', 'Showers drift inland'),
  }),
  graphic('news-flash-desk', 'Headline and time', 'Newsroom', ['alert', 'clock'], {
    corner: clock(), ribbon: strap('Update', 'Pier design chosen at town meeting'),
  }),

  graphic('festival-relay', 'Festival broadcast', 'Music and arts', ['festival', 'stage'], {
    station: location('STAGE A', 'Hall'), right: rundown('Tin Comet', 'Brass set', 'All in'),
    badge: { kind: 'social', handle: '#HallStage' },
  }),
  graphic('record-sleeve', 'Now playing', 'Music and arts', ['music', 'radio'], {
    corner: bug('SIDE B'), name: guest('Track 04', 'Low beam', 'Tin Comet'),
    crawl: crawl('Session', 'Organ · Bass · Percussion'),
  }),
  graphic('film-tail', 'Film credits', 'Music and arts', ['credits', 'film'], {
    centre: credits('After the tide', 'Camera · Bay Unit | Sound · Inlet Studio | Edit · Cut Room'),
    ribbon: strap('Thanks', 'Made with the harbour volunteers'),
  }),
  graphic('gallery-talk', 'Artist talk', 'Music and arts', ['gallery', 'interview'], {
    station: location('TALK', 'Room two'), name: guest('Studio', 'Paper Axis', 'Maps at human scale'),
  }),

  graphic('quiz-break', 'Audience quiz', 'Audience', ['trivia', 'nature'], {
    corner: bug('ROUND 1'), centre: quiz('Which is a seaweed?', 'Kelp', 'Coral', 'Sponge', 'Urchin'),
    ribbon: strap('Play', 'Choose A, B, C or D'),
  }),
  graphic('quiz-reveal', 'Quiz answer', 'Audience', ['trivia', 'answer'], {
    station: location('ANSWER', 'Round 1'), centre: vote('A · Kelp', 'A brown alga', 'Forms forests', 'One point'),
    ribbon: strap('Next', 'Creatures of the reef'),
  }),
  graphic('listener-vote', 'Listener poll', 'Audience', ['radio', 'poll'], {
    left: vote('Encore vote', 'Strings · 58%', 'Brass · 42%', 'Poll closed'),
    right: rundown('Vote recap', 'Strings', 'Sign off'),
  }),
  graphic('community-roll', 'Volunteer credits', 'Audience', ['club', 'credits'], {
    station: location('THANKS', 'Volunteers'),
    centre: credits('Behind the gate', 'Track crew | Gate team | Lap scorers | Commentators'),
    crawl: crawl('Join in', 'Ask the club about the next working bee'),
  }),
];
