// Areas the emergency monitor can watch. Add a town by adding an entry:
//   id        short name used in the address, e.g. ?area=koroit
//   name      shown on the page
//   centre    [latitude, longitude]
//   radiusKm  default distance to watch around the centre
//   district  Victorian fire weather district, for fire danger and Total Fire Ban
//   towns     place names; a warning that names one of these is shown even if
//             its map point is outside the radius
// The first entry is the default.
export const AREAS = [
  {
    id: 'koroit',
    name: 'Koroit and district',
    centre: [-38.2920, 142.3680],
    radiusKm: 25,
    district: 'South West',
    towns: ['Koroit', 'Kirkstall', 'Woolsthorpe', 'Winslow', 'Illowa', 'Southern Cross', 'Mailors Flat',
      'Yarpturk', 'Yangery', 'Tower Hill', 'Killarney', 'Crossley', 'Rosebrook', 'Hawkesdale', 'Warrnambool', 'Port Fairy'],
  },
  {
    id: 'warrnambool',
    name: 'Warrnambool and district',
    centre: [-38.3820, 142.4840],
    radiusKm: 25,
    district: 'South West',
    towns: ['Warrnambool', 'Allansford', 'Bushfield', 'Woodford', 'Dennington', 'Illowa', 'Koroit', 'Panmure', 'Purnim', 'Wangoom', 'Mailors Flat'],
  },
  {
    id: 'port-fairy',
    name: 'Port Fairy and district',
    centre: [-38.3840, 142.2370],
    radiusKm: 25,
    district: 'South West',
    towns: ['Port Fairy', 'Killarney', 'Yambuk', 'Orford', 'Kirkstall', 'Koroit', 'Rosebrook', 'Codrington'],
  },
];

export const RADII = [10, 25, 50, 100];
export const INTERVALS = [30, 60, 120, 300]; // seconds between checks
