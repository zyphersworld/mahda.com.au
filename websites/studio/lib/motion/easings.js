/** Named easings shared by the director and the round-6 compiler. */
export const EASINGS = Object.freeze({
  gentle: 'cubic-bezier(.22,.61,.36,1)', cinematic: 'cubic-bezier(.16,1,.3,1)', spring: 'cubic-bezier(.34,1.56,.64,1)', linear: 'linear', smooth: 'ease',
  'ease-in': 'ease-in', 'ease-out': 'ease-out', 'ease-in-out': 'ease-in-out',
  'sine-in': 'cubic-bezier(.47,0,.745,.715)', 'sine-out': 'cubic-bezier(.39,.575,.565,1)', 'sine-in-out': 'cubic-bezier(.445,.05,.55,.95)',
  'quad-in': 'cubic-bezier(.55,.085,.68,.53)', 'quad-out': 'cubic-bezier(.25,.46,.45,.94)', 'quad-in-out': 'cubic-bezier(.455,.03,.515,.955)',
  'cubic-in': 'cubic-bezier(.55,.055,.675,.19)', 'cubic-out': 'cubic-bezier(.215,.61,.355,1)', 'cubic-in-out': 'cubic-bezier(.645,.045,.355,1)',
  'quart-in': 'cubic-bezier(.895,.03,.685,.22)', 'quart-out': 'cubic-bezier(.165,.84,.44,1)', 'quart-in-out': 'cubic-bezier(.77,0,.175,1)',
  'quint-in': 'cubic-bezier(.755,.05,.855,.06)', 'quint-out': 'cubic-bezier(.23,1,.32,1)', 'quint-in-out': 'cubic-bezier(.86,0,.07,1)',
  'expo-in': 'cubic-bezier(.95,.05,.795,.035)', 'expo-out': 'cubic-bezier(.19,1,.22,1)', 'expo-in-out': 'cubic-bezier(1,0,0,1)',
  'circ-in': 'cubic-bezier(.6,.04,.98,.335)', 'circ-out': 'cubic-bezier(.075,.82,.165,1)', 'circ-in-out': 'cubic-bezier(.785,.135,.15,.86)',
  'back-in': 'cubic-bezier(.6,-.28,.735,.045)', 'back-out': 'cubic-bezier(.175,.885,.32,1.275)', 'back-in-out': 'cubic-bezier(.68,-.55,.265,1.55)',
});
