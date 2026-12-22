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
  // More south-west towns (centres from community/data/towns.json, OpenStreetMap).
  { id: 'portland', name: 'Portland and district', centre: [-38.3456, 141.6042], radiusKm: 25, district: 'South West',
    towns: ['Portland', 'Allestree', 'Narrawong', 'Portland North'] },
  { id: 'hamilton', name: 'Hamilton and district', centre: [-37.7434, 142.0243], radiusKm: 25, district: 'South West',
    towns: ['Hamilton', 'Tarrington', 'Wannon'] },
  { id: 'camperdown', name: 'Camperdown and district', centre: [-38.2319, 143.1466], radiusKm: 25, district: 'South West',
    towns: ['Camperdown', 'Cobden', 'Naroghid', 'Noorat', 'Pomborneit North'] },
  { id: 'terang', name: 'Terang and district', centre: [-38.2400, 142.9147], radiusKm: 25, district: 'South West',
    towns: ['Terang', 'Cobden', 'Ecklin South', 'Framlingham', 'Garvoc', 'Laang', 'Naroghid', 'Noorat', 'Panmure'] },
  { id: 'cobden', name: 'Cobden and district', centre: [-38.3282, 143.0779], radiusKm: 25, district: 'South West',
    towns: ['Cobden', 'Camperdown', 'Ecklin South', 'Naroghid', 'Terang', 'Timboon'] },
  { id: 'heywood', name: 'Heywood and district', centre: [-38.1324, 141.6261], radiusKm: 25, district: 'South West',
    towns: ['Heywood', 'Allestree', 'Narrawong', 'Tyrendarra'] },
  { id: 'casterton', name: 'Casterton and district', centre: [-37.5853, 141.4038], radiusKm: 25, district: 'South West',
    towns: ['Casterton', 'Merino', 'Sandford'] },
  { id: 'mortlake', name: 'Mortlake and district', centre: [-38.0814, 142.8057], radiusKm: 25, district: 'South West',
    towns: ['Mortlake', 'Ellerslie', 'Hexham', 'Noorat'] },
  { id: 'coleraine', name: 'Coleraine and district', centre: [-37.5999, 141.6896], radiusKm: 25, district: 'South West',
    towns: ['Coleraine', 'Merino', 'Wannon'] },
  { id: 'timboon', name: 'Timboon and district', centre: [-38.4847, 142.9806], radiusKm: 25, district: 'South West',
    towns: ['Timboon', 'Cobden', 'Ecklin South', 'Laang', 'Nirranda', 'Peterborough', 'Port Campbell', 'Simpson'] },
  { id: 'port-campbell', name: 'Port Campbell and district', centre: [-38.6197, 142.9954], radiusKm: 25, district: 'South West',
    towns: ['Port Campbell', 'Peterborough', 'Timboon'] },
  { id: 'dunkeld', name: 'Dunkeld and district', centre: [-37.6495, 142.3442], radiusKm: 25, district: 'South West',
    towns: ['Dunkeld', 'Glenthompson'] },
  { id: 'penshurst', name: 'Penshurst and district', centre: [-37.8754, 142.2915], radiusKm: 25, district: 'South West',
    towns: ['Penshurst'] },
  { id: 'allansford', name: 'Allansford and district', centre: [-38.3862, 142.6002], radiusKm: 25, district: 'South West',
    towns: ['Allansford', 'Cudgee', 'Framlingham', 'Illowa', 'Laang', 'Mailors Flat', 'Nirranda', 'Panmure', 'Purnim', 'Warrnambool'] },
  { id: 'woolsthorpe', name: 'Woolsthorpe and district', centre: [-38.1857, 142.4314], radiusKm: 25, district: 'South West',
    towns: ['Woolsthorpe', 'Hawkesdale', 'Illowa', 'Kirkstall', 'Koroit', 'Mailors Flat', 'Purnim'] },
];

export const RADII = [10, 25, 50, 100];
export const INTERVALS = [30, 60, 120, 300]; // seconds between checks
