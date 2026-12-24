// Original fictional sites. Demo addresses use reserved example.com domains.
// No downloads, client records, dates for events, prices or booking backends.
// Theme tokens come from the same local OFL collection as the theme picker.
import { THEMES } from './themes.js?v=9546a95';

// Purpose-first picker labels are UI-only; keep the fictional site's own name intact.
const PICKER_NAMES = {
  'little-oven': 'Bakery & café',
  'true-joint': 'Joinery & trades',
  'tin-comet': 'Band & live music',
  'clay-loop': 'Speedway club',
  'seed-circle': 'Community garden',
  'bay-wire': 'Local news',
  'paper-axis': 'Design portfolio',
  'ink-fair': 'Festival & events',
  'slip-ware': 'Ceramics shop',
  'reef-log': 'Marine journal',
  'still-bay': 'Accommodation',
  'night-relay': 'Radio programme',
};

function starter(id, name, group, tags, theme, glyph, backgrounds,
  eyebrow, heading, tagline, cta, aboutTitle, story, servicesIntro, cards, contactIntro) {
  const design = THEMES.find(item => item.id === theme);
  // A plain document still opens in a checkout without the theme pack.
  const { brand, text, background, accent: themeAccent } = design?.colors ?? {
    brand: '#103653', text: '#121928', background: '#fffdfa', accent: '#ffe08a',
  };
  // Lighter label inks over the luminous stops in these three prints.
  const accent = ({ ember: '#ffdb9e', riso: '#ffb8b0', harbour: '#ffdd90' })[theme] ?? themeAccent;
  const config = {
    demo: true, tier: 'community', name, siteUrl: 'https://' + id + '.example.com',
    description: name + ' — ' + tagline, tagline, cta,
    location: { town: 'Gull Bay', state: 'VIC' }, contact: { email: id + '@example.com' },
    provider: { name: 'Greene Sites' }, privacyUpdated: '2026-12-24',
    theme: { brand, text, background, accent, font: design?.fonts.body ?? 'dm', headingFont: design?.fonts.heading ?? 'archivo' },
    hero: { eyebrow, heading }, about: { heading: aboutTitle, body: [story] },
    servicesIntro, services: cards.map(([title, body]) => ({ title, body })), contactIntro,
  };
  if (design) {
    const { layout, type, shape, spacing, button, picture } = design;
    config.look = structuredClone({ theme, layout, type, shape, spacing, button, picture });
  }
  const panel = preset => ({ layers: [], cues: [], background: { preset } });
  const mark = {
    id: id + '-mark', base: { x: 7600, y: 1300, w: 1650, h: 2200, z: 1 },
    content: { kind: 'icon', glyph, label: '' },
  };
  // The unpainted hero blends brand into accent. On dark themes both
  // can be bright, leaving no contrast for the white title or accent label.
  const [preset, angle] = backgrounds;
  const paint = {
    preset, angle, opacity: 100, blend: 'normal', color: '#152537', shade: true,
  };
  const scenes = {
    hero: { layers: [mark], cues: [], background: paint },
    about: panel(backgrounds[2]), services: panel(backgrounds[3]), contact: panel(backgrounds[4]),
  };
  const doc = { format: 'sww-site', version: 1, assets: [], config, creative: { version: 1, presence: 0, scenes } };
  return { id, name: PICKER_NAMES[id] ?? name, group, tags, theme, doc };
}

export const TEMPLATES = [
  starter('little-oven', 'Little Oven', 'Food and retail', ['cafe', 'bakery'], 'ember', '☕︎', ['linear-bronze', 115, 'dawn', 'paper', 'dots'],
    'Bakery and coffee bar', 'Break bread', 'Follow the smell of brown butter to our little corner of the bay.', 'Plan a visit',
    'Behind the counter', 'A long bench runs from the espresso machine to the oven. Take a seat and watch the next tray of buns come out.',
    'Three favourites from the counter.', [
      ['Coil', 'Cardamom, orange zest and a twist of burnt sugar.'],
      ['Toast', 'Thick rye with whipped ricotta and pear.'],
      ['Filter', 'A small pot to share while the bread cools.'],
    ], 'Tell us your group size and any dietary questions before you visit.'),

  starter('true-joint', 'True Joint', 'Local services', ['tradie', 'joinery'], 'bench', '✚', ['grid', 0, 'grid', 'tint', 'ink'],
    'Gull Bay joinery', 'Made to fit', 'Custom timber work for tight corners, narrow halls and well-used kitchens.', 'Ask for a quote',
    'Start with the room', 'Show us the drawer that sticks or the corner you never use. A sketch of the space gives us a place to start.',
    'Choose the job that comes closest.', [
      ['Repair', 'Keep the original doors and renew the runners.'],
      ['Build', 'Fit storage under stairs or along an uneven wall.'],
      ['Finish', 'Compare grain, edge profiles and handles.'],
    ], 'Send rough measurements and a photo of the space with your enquiry.'),

  starter('tin-comet', 'Tin Comet', 'Arts and events', ['band', 'music'], 'stage', '♫', ['stripes', 118, 'dots', 'paper', 'stripes'],
    'Garage soul trio', 'Turn it up', 'Three voices, one battered organ and a suitcase full of percussion.', 'Book a set',
    'From the shed', 'The first rehearsals happened between a workbench and a stack of old chairs. We still play close enough to share a microphone.',
    'Choose a sound for the room.', [
      ['Unplugged', 'Hand drums and three-part harmony.'],
      ['Full set', 'Electric organ, bass and floor tom.'],
      ['Workshop', 'Build a rhythm from everyday objects.'],
    ], 'Include the venue, date and available sound equipment.'),

  starter('clay-loop', 'Clay Loop', 'Sport and clubs', ['speedway', 'sprintcar'], 'scrutineer', '★', ['geometric', 0, 'stripes', 'tint', 'grid'],
    'Speedway club', 'On the clay', 'Meet the drivers, learn the flags and find a crew at the Gull Bay oval.', 'Join the club',
    'Beyond the fence', 'A race night begins long before the first heat. Meet the people who prepare the clay and keep the lap charts.',
    'Find your place at the track.', [
      ['Watch', 'Ask about accessible viewing and the race programme.'],
      ['Volunteer', 'Meet the gate, scoring and grounds teams.'],
      ['Race', 'Request the current entry pack from the secretary.'],
    ], 'Tell the secretary which part of the club interests you.'),

  starter('seed-circle', 'Seed Circle', 'Sport and clubs', ['community', 'garden'], 'sunroom', '✿', ['topography', 0, 'dots', 'paper', 'brand'],
    'Neighbourhood garden', 'Grow together', 'Share seed, borrow tools and learn what grows in salty coastal air.', 'Get involved',
    'A garden in common', 'One bed is for the kitchen, one is for pollinators and one is for experiments. Leave a note in the garden book when you try something new.',
    'Bring a little time or something to swap.', [
      ['Seed shelf', 'Label envelopes with variety and harvest year.'],
      ['Tool library', 'Find a fork, trowel or watering can.'],
      ['Working bee', 'Join a crew to mulch the paths.'],
    ], 'Ask for directions, access information or the next working bee.'),

  starter('bay-wire', 'Bay Wire', 'Editorial', ['news', 'desk'], 'newsroom', '◆', ['noise', 0, 'paper', 'grid', 'ink'],
    'Independent news desk', 'Bay briefing', 'Short reports on the streets, shoreline and meeting rooms of Gull Bay.', 'Send a lead',
    'The lead story', 'What happens to a fishing shed after the boats leave? Our waterfront series follows the debate over a new use for the old slipway.',
    'Explore the reporting desks.', [
      ['Civic', 'Decisions from the council chamber in plain language.'],
      ['Coast', 'Field notes from the dunes and rock pools.'],
      ['Culture', 'A closer look inside local rehearsal rooms.'],
    ], 'Send a story tip or a correction with the article title and source.'),

  starter('paper-axis', 'Paper Axis', 'Arts and events', ['portfolio', 'design'], 'folio', '✦', ['linear-graphite', 130, 'paper', 'tint', 'paper'],
    'Selected work', 'Paper in space', 'An independent design practice working across print, signage and exhibitions.', 'Start a brief',
    'Working at scale', 'A folded map and a wall of type both need a clear reading order. We test each design at the size people will encounter it.',
    'Three studies in wayfinding.', [
      ['01 Fold', 'A pocket atlas of the harbour steps.'],
      ['02 Line', 'Painted markers through an old wool store.'],
      ['03 Light', 'Translucent lettering for a glass foyer.'],
    ], 'Describe the audience, setting and scale of your project.'),

  starter('ink-fair', 'Ink Fair', 'Arts and events', ['event', 'festival'], 'riso', '✪', ['halftone', 0, 'stripes', 'dots', 'brand'],
    'Small press weekend', 'Print party', 'A gathering of local printers, zine makers and readers in the old hall.', 'Join the list',
    'Around the press', 'Watch a print take shape one ink at a time. Follow the drying racks to the swap table and take home a page from the community edition.',
    'Build your own route through the hall.', [
      ['Press room', 'Watch a two-colour proof being pulled.'],
      ['Bindery', 'Fold a single sheet into a pocket book.'],
      ['Exchange', 'Trade an edition with another maker.'],
    ], 'Ask for the programme, access guide or exhibitor information.'),

  starter('slip-ware', 'Slip Ware', 'Food and retail', ['shop', 'ceramics'], 'kiln', '●', ['espresso', 0, 'tint', 'paper', 'dawn'],
    'Studio ceramics', 'Clay for daily use', 'Small batches of stoneware for the breakfast table and the slow evening meal.', 'Enquire',
    'Kiln notes', 'Iron flecks come through the glaze in different places on every piece. A thumb mark under the handle records the last touch before firing.',
    'Browse the collection by shape.', [
      ['Low bowl', 'A broad rim in a warm oat glaze.'],
      ['Tea cup', 'A narrow foot with a satin blue finish.'],
      ['Pitcher', 'A pinched lip and a wide strap handle.'],
    ], 'Send the shape, glaze and quantity you have in mind.'),

  starter('reef-log', 'Reef Log', 'Editorial', ['marine', 'journal'], 'harbour', '⚓︎', ['waves', 0, 'waves', 'sea', 'paper'],
    'Coastal field journal', 'Below the tide', 'Sketches and observations from the shallow pools along our changing coast.', 'Contribute',
    'The same pool twice', 'Return to a familiar ledge as the water falls. A patch of red weed folds down and reveals a line of tiny shells.',
    'Start with one of the field collections.', [
      ['Margins', 'Drawings of the high water line.'],
      ['Shelters', 'Notes on the undersides of ledges.'],
      ['Colour', 'Seasonal shifts in the kelp beds.'],
    ], 'Send an observation with its date and a general description of the habitat.'),

  starter('still-bay', 'Still Bay', 'Local services', ['stay', 'retreat'], 'salt', '☾', ['linear-reef', 108, 'sea', 'paper', 'waves'],
    'Coastal cabins', 'Room to pause', 'A small group of cabins tucked between a stand of gums and the inlet.', 'Ask about stays',
    'A slower morning', 'Open the shutters to the sound of the inlet. Take your tea to the sheltered deck and watch the light move through the trees.',
    'Find a space that suits your visit.', [
      ['The loft', 'A reading nook above the canopy.'],
      ['The deck', 'A wide veranda facing the water.'],
      ['The studio', 'A quiet table for drawing and writing.'],
    ], 'Include your preferred dates, guest numbers and any access needs.'),

  starter('night-relay', 'Night Relay', 'Editorial', ['radio', 'broadcast'], 'signal', '✧', ['glow', 0, 'grid', 'paper', 'dots'],
    'Community radio', 'After dark', 'Local sounds, field recordings and long conversations from the night desk.', 'Pitch a show',
    'At the microphone', 'A ferry horn, a workshop door and rain on the studio roof open our sound diary. Each episode begins with a sound sent in by a listener.',
    'Find a segment to contribute to.', [
      ['Room tone', 'A listening tour of familiar spaces.'],
      ['Side two', 'Musicians tell the story behind a record.'],
      ['Open line', 'Questions from across the district.'],
    ], 'Tell us about your idea and who would take part.'),
];
