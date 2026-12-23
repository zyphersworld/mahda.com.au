// Original studio CSS recipes. Documents carry only ids and bounded controls.
export const BLENDS = ['normal','multiply','screen','overlay','soft-light','color','luminosity'];
export const PAINTS = { custom: { label:'Custom', group:'Colour' } };
const palettes = {
  Brights:'Lemon:ffeb15 Coral:ff624a Lime:95ed17 Aqua:18eacf Azure:158aff Iris:754aff Pink:ff328c Mango:ff9722',
  Pastels:'Butter:fff2b3 Peach:ffdac6 Rose:ffcfe1 Lilac:ebd4ff Ice:d1eaff Mint:bcf9e2 Sage:d7eac9 Linen:f6ebdf',
  Earth:'Dune:d3b47e Clay:b76448 Bark:593827 Moss:646e37 Ochre:d29638 Fern:254932 Sand:e6d7bd Umber:774530',
  Greys:'Snow:ffffff Pearl:f2f4f6 Cloud:d6d9dd Silver:a2a7ac Pewter:717780 Slate:424954 Coal:222427 Black:000000',
  'Dark modes':'Ink:0f1221 Ocean:052738 Forest:062e28 Wine:350f27 Night:241538 Carbon:101315',
  'Brand · Coast':'Deep:003561 Tide:00738a Foam:99ede6 Sunrise:ffbb70',
  'Brand · Editorial':'Plum:4a1647 Berry:b40055 Ivory:fff7ea Espresso:291f20',
  'Brand · Industry':'Steel:263953 Cobalt:1045bf Signal:ffab00 Mist:dbe8f4',
};
for (const [group, row] of Object.entries(palettes)) {
  for (const pair of row.split(' ')) {
    const [label, hex] = pair.split(':');
    PAINTS[label.toLowerCase()] = { group, label, css:'#' + hex };
  }
}
const blends = {
  Reef:'#052643,#038696,#9bf9da', Ember:'#42132b,#eb462d,#ffbd63',
  Dusk:'#171441,#813c99,#ff9172', Glacier:'#073b78,#51beee,#efffff',
  Grove:'#102920,#32783e,#b3e87a', Bloom:'#550759,#fc5192,#ffdfb4',
  Voltage:'#170d47,#3635ff,#04e7ff', Bronze:'#241616,#b76b36,#fff0b2',
  Graphite:'#08090e,#495766,#b0bdce', Lagoon:'#04565d,#30e2c7,#fbed8d',
};
for (const group of ['Linear','Radial','Conic']) {
  for (const [label, stops] of Object.entries(blends)) {
    const css = group === 'Linear' ? 'linear-gradient(var(--turn),' + stops + ')'
      : group === 'Radial' ? 'radial-gradient(circle at calc(50% + 35% * sin(var(--turn))) calc(50% - 35% * cos(var(--turn))),' + stops + ')'
      : 'conic-gradient(from var(--turn),' + stops + ',' + stops.split(',')[0] + ')';
    PAINTS[group.toLowerCase() + '-' + label.toLowerCase()] = { group, label, css };
  }
}
const designs = {
  Dots:'radial-gradient(#adcfff 1.5px,transparent 2px) 0 0/18px 18px #142e51',
  Grid:'linear-gradient(#ffffff30 1px,transparent 1px) 0 0/28px 28px,linear-gradient(90deg,#ffffff30 1px,transparent 1px) 0 0/28px 28px #003961',
  Stripes:'repeating-linear-gradient(var(--turn),#931451 0 14px,#611d51 14px 28px)',
  Waves:'radial-gradient(ellipse 28px 14px at 50% 100%,transparent 75%,#87ffff 78% 84%,transparent 87%) 0 0/56px 20px #036575',
  Noise:'repeating-radial-gradient(circle at 13% 70%,#fff2 0 .6px,transparent .8px 2px) 0 0/9px 13px,repeating-conic-gradient(#0002 0 6deg,#fff1 7deg 11deg) 0 0/17px 23px #455362',
  Paper:'repeating-linear-gradient(1deg,#87632215 0 1px,transparent 1px 4px),linear-gradient(115deg,#fff4da,#dac6ae)',
  Halftone:'radial-gradient(#ffcc56 32%,transparent 34%) 0 0/12px 12px #411740',
  Geometric:'conic-gradient(from 30deg,#175179 120deg,#10365f 0 240deg,#23738c 0) 0 0/64px 56px',
  Topography:'repeating-radial-gradient(ellipse at 20% 85%,transparent 0 11px,#ffffff36 12px 13px,transparent 14px 19px),linear-gradient(30deg,#0b3530,#22795e)',
  Duotone:'linear-gradient(var(--turn),#35147bec,#ef386caf)',
  Cyanotype:'linear-gradient(var(--turn),#001464ee,#02eece88)',
  Glass:'linear-gradient(115deg,#fff4,#fff1 48%,#fff3 49%,#fff1)',
  Frost:'linear-gradient(150deg,#e7f4ff66,#7997be44)',
  Glow:'radial-gradient(ellipse at 78% 25%,#e362fa,transparent 45%),radial-gradient(circle at 20% 90%,#166ffa,#121028 65%)',
};
const motion = {
  Drift:'linear-gradient(var(--turn),#171245,#db367a,#fea46a)',
  Float:'radial-gradient(circle at 35% 30%,#fff4 9%,transparent 9.2%),radial-gradient(circle at 70% 60%,#41ceec 16%,transparent 16.2%) #152756',
  Particles:'radial-gradient(#fffa 1px,transparent 2px) 0 0/51px 67px,radial-gradient(#fff6 2px,transparent 3px) 0 0/89px 77px #0c2343',
  Aurora:'radial-gradient(ellipse at 28% 20%,#13eebc,transparent 44%),linear-gradient(140deg,#061538,#732aa0,#1787be)',
  Scanlines:'repeating-linear-gradient(#0004 0 1px,transparent 1px 5px),linear-gradient(#12284aad,#233fb666)',
};
for (const [group, recipes] of Object.entries({ Designs: designs, Moving: motion })) {
  for (const [label, css] of Object.entries(recipes)) PAINTS[label.toLowerCase()] = { group, label, css };
}
export const DEFAULT_PAINT = { preset:'custom', color:'#175179', angle:135, opacity:100, blend:'normal', shade:true };
export function validPaint(p) {
  return p && typeof p.preset === 'string' && Object.hasOwn(PAINTS,p.preset)
    && Object.keys(p).every(k => Object.hasOwn(DEFAULT_PAINT,k))
    && typeof p.color === 'string' && /^#[a-f0-9]{6}$/i.test(p.color)
    && Number.isInteger(p.angle) && p.angle >= 0 && p.angle <= 360
    && Number.isInteger(p.opacity) && p.opacity >= 0 && p.opacity <= 100
    && BLENDS.includes(p.blend) && typeof p.shade === 'boolean';
}
export function paintHero(host,p) {
  if (!host || !validPaint(p)) return;
  const recipe = PAINTS[p.preset];
  const layer = document.createElement('div');
  layer.className = 'hero-paint';
  layer.dataset.paint = p.preset;
  layer.style.setProperty('--turn', p.angle + 'deg');
  layer.style.background = recipe.css || p.color;
  layer.style.opacity = String(p.opacity / 100);
  layer.style.mixBlendMode = p.blend;
  if (recipe.group === 'Moving') layer.classList.add('paint-moving');
  host.append(layer);
  if (p.shade) {
    const tint = document.createElement('div');
    tint.className = 'paint-shade';
    host.append(tint);
  }
}
