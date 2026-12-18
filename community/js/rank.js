// Order of the Local Resources list.
//
// This is the one place to change how the list is sorted. It is a guess at
// what most people opening a place need first, not a measurement: essentials
// (emergency, food, housing, health, support) come before clubs and hobbies.
// Every number below can be edited by hand.
//
// score = need weight for the category
//       + small bonuses for things that make a resource easier to use
//       - a small penalty for distance from the place you opened
//       + community votes, once voting exists (capped, see VOTE_CAP)
//
// The module has no imports so the tests can load it on its own.

/** Need weight by category. The first rule whose pattern matches the
 *  resource's category wins. Categories come from the hand-checked lists,
 *  OpenStreetMap place types and council community directories. */
export const NEED_RULES = [
  // Volunteer brigade and SES unit listings from council directories. In an
  // emergency people call 000 or the SES line, which are listed as Emergency.
  [/^(fire|ses)$/i, 45, 'Volunteer brigade or unit'],
  // Before the emergency rule, so "Food & emergency relief" counts as food.
  [/food/i, 95, 'Food relief'],
  [/emergency|crisis/i, 100, 'Emergency and crisis'],
  [/housing|homeless/i, 95, 'Housing'],
  [/mental/i, 90, 'Mental health'],
  [/health|hospital/i, 90, 'Health'],
  [/support|charit/i, 85, 'Support services and lines'],
  [/famil|child|youth|aged|disab|senior|adult day/i, 75, 'Families, youth, aged and disability'],
  [/government|justice of the peace/i, 65, 'Government services'],
  [/council/i, 60, 'Council services'],
  [/librar|learning|education|school|kinder|preschool/i, 55, 'Libraries and learning'],
  [/communit|neighbourhood|hall|men'?s shed/i, 55, 'Community houses and halls'],
  [/waste|environment/i, 40, 'Waste and environment'],
  [/service club|country women/i, 40, 'Service clubs'],
  [/visitor|tourist/i, 30, 'Visitor information'],
];
/** Weight for anything no rule matches (sport, hobbies, arts, history). */
export const DEFAULT_NEED = 25;

export const BONUS = {
  /** Checked by hand against an official source. */
  checked: 10,
  /** Has a phone number to call. */
  phone: 5,
  /** Its description says it is open around the clock. */
  allHours: 5,
  /** Has an exact point on the map. */
  mapped: 3,
};
/** Points lost per kilometre from the place you opened. */
export const DISTANCE_PER_KM = 1;
/** Most points distance can take away, so a far-off essential still beats a
 *  nearby hobby club. */
export const DISTANCE_CAP = 15;
/** Most points community votes can add or take away. Smaller than the gap
 *  between essentials and clubs, so a handful of votes cannot bury a food
 *  bank under a sports club, or lift a club above a crisis line. */
export const VOTE_CAP = 20;
/** Points per net vote before the cap. */
export const VOTE_STEP = 2;

const ALL_HOURS = /\b24 hours\b|\b24\/7\b|\bany ?time\b|\bday and night\b/i;

export function needOf(cat) {
  const c = String(cat || '');
  for (const [re, weight] of NEED_RULES) if (re.test(c)) return weight;
  return DEFAULT_NEED;
}

export function voteBoost(net) {
  const n = Number(net) || 0;
  return Math.max(-VOTE_CAP, Math.min(VOTE_CAP, n * VOTE_STEP));
}

/** Score one resource. `r` uses the same fields as the list rows:
 *  cat, kind ('checked' | 'listing' | 'osm'), ph, what, lat, dist (metres).
 *  `net` is up votes minus down votes, or 0. */
export function scoreResource(r, net = 0) {
  let s = needOf(r.cat);
  if (r.kind === 'checked') s += BONUS.checked;
  if (r.ph) s += BONUS.phone;
  if (ALL_HOURS.test(r.what || '')) s += BONUS.allHours;
  if (r.lat != null) s += BONUS.mapped;
  if (r.dist != null) s -= Math.min(DISTANCE_CAP, (r.dist / 1000) * DISTANCE_PER_KM);
  return s + voteBoost(net);
}

/** Sort a list in place, highest score first, then nearest, then by name.
 *  `votes` maps a resource key to its net vote, for later. */
export function rankResources(list, votes = null, keyOf = null) {
  const score = new Map(list.map((r) => [r, scoreResource(r, votes && keyOf ? votes[keyOf(r)] : 0)]));
  return list.sort((a, b) => score.get(b) - score.get(a)
    || (a.dist ?? 1e12) - (b.dist ?? 1e12)
    || String(a.n).localeCompare(String(b.n)));
}
