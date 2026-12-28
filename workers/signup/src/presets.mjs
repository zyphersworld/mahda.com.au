// The five looks shown on the website service page, as starting themes for a new client.
// A client's own colours replace these later; every preset passes the contrast checks.
export const PRESETS = {
  harbour: {
    label: 'Harbour (cafes, food, shops)',
    theme: { brand: '#a8391c', text: '#2a1a12', background: '#f6efe4', accent: '#5b6b3a', font: 'dm' },
  },
  'hi-vis': {
    label: 'Hi-Vis (trades and services)',
    theme: { brand: '#111418', text: '#111418', background: '#ffffff', accent: '#ffc21a', font: 'inter', header: 'solid' },
    headerPhone: true,
  },
  encore: {
    label: 'Encore (bands, artists, venues)',
    theme: { brand: '#ff7ab8', text: '#f4f0f8', background: '#0c0a10', accent: '#ff7ab8', font: 'grotesk' },
  },
  commons: {
    label: 'Commons (clubs, groups, charities)',
    theme: { brand: '#2457d6', text: '#14213d', background: '#f2f6ff', accent: '#2457d6', font: 'nunito' },
  },
  ledger: {
    label: 'Ledger (professional services)',
    theme: { brand: '#0f3d3e', text: '#18181b', background: '#fbfbf9', accent: '#0f3d3e', font: 'manrope' },
  },
};
