// Plain words for warning levels and fire danger ratings, so people who don't
// know the Australian Warning System can tell what a level means at a glance.
// Wording follows the Australian Warning System and the Australian Fire Danger
// Rating System; the official warning text always comes first.

const WARNING_WORDS = {
  'emergency warning': 'Highest level. You may be in danger and need to act now. Any delay puts lives at risk.',
  'emergency': 'Highest level. You may be in danger and need to act now. Any delay puts lives at risk.',
  'evacuate now': 'Leave now if the warning says your area should evacuate.',
  'watch and act': 'Conditions are changing. Start taking action now to protect yourself and your family.',
  'prepare to evacuate': 'Get ready to leave. Follow the warning for when and where to go.',
  'advice': 'An incident has started. No immediate danger. Stay up to date in case things change.',
  'community update': 'Information about an incident or recovery. Read the full warning.',
  'community information': 'Information about an incident or recovery. Read the full warning.',
  'met': 'A Bureau of Meteorology weather warning. Read it for the areas and times it covers.',
};

const FDR_WORDS = {
  moderate: 'Plan and prepare.',
  high: 'Be ready to act.',
  extreme: 'Take action now to protect life and property.',
  catastrophic: 'For your survival, leave bushfire risk areas.',
};

export const warningWords = (level) => WARNING_WORDS[String(level || '').trim().toLowerCase()] || '';

export function fdrWords(rating) {
  const r = String(rating || '').toLowerCase();
  for (const k of ['catastrophic', 'extreme', 'high', 'moderate']) if (r.includes(k)) return FDR_WORDS[k];
  return '';
}

export const AWS_LINK = 'https://www.australianwarningsystem.com.au/';
