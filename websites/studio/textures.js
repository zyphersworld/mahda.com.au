// Original South West Sites CSS materials. Assign face/side to background-image.
// Preview is a CSS image too. Persist the id only, never CSS from a document.
const linear = (angle, stops) => 'linear-gradient(' + angle + 'deg,' + stops + ')';
const grain = 'repeating-linear-gradient(0deg,#ffffff25 0 1px,#0002 1px 2px),';
const fleck = 'repeating-radial-gradient(ellipse at 13% 30%,#ffffff20 0 1px,transparent 1px 4px),';
const rows = [
  ['chrome','Chrome',linear(175,'#142132,#fff 42%,#788da4 49%,#101822 51%,#e6f5ff 86%,#587891'),'#33475e'],
  ['brushed','Brushed metal',grain + linear(110,'#647381,#eefaff,#596574'),'#42474c'],
  ['gold','Gold',linear(120,'#804000,#ffcf46,#fffdd4,#da8910,#fff093'),'#884b06'],
  ['silver','Silver',linear(145,'#788492,#fff,#bbbfcb,#f4ffff'),'#596479'],
  ['copper','Copper',linear(70,'#702315,#f7955c,#ffdfba,#ac451d'),'#70290d'],
  ['wood','Wood','repeating-radial-gradient(ellipse at 30% 200%,#723114,#d49251 5%,#90451a 8%)','#572910'],
  ['stone','Stone',fleck + linear(36,'#66605a,#b3aa95,#575453'),'#49443d'],
  ['marble','Marble','repeating-linear-gradient(126deg,#faf9f1,#d5dde1 17%,#8c9ea1 18%,#fff 19%,#eee 38%)','#738286'],
  ['concrete','Concrete',grain + fleck + linear(45,'#777,#c6c6bf'),'#525352'],
  ['glass','Glass',linear(135,'#83d6ff88,#fff 34%,#99deff99 36%,#d9feffcf'),'#4c849c'],
  ['neon','Neon glow',linear(0,'#cf00ff,#ff78ee,#fff,#57ffff,#0089ff'),'#5710af'],
  ['holo','Holographic','conic-gradient(from 45deg,#8ff,#ffc4ff,#ffe790,#bbaaff,#8ff)','#62459b'],
  ['carbon','Carbon fibre','repeating-linear-gradient(45deg,#ffffff14 0 2px,transparent 2px 5px),repeating-linear-gradient(-45deg,#12181c 0 4px,#38424a 4px 8px)','#11151a'],
  ['leather','Leather',fleck + linear(108,'#472314,#98543c,#4e2617'),'#36130c'],
  ['plastic','Plastic',linear(180,'#ff8e89,#ef2636 46%,#ac0026 48%,#ff5050'),'#800522'],
  ['lagoon','Lagoon',linear(140,'#90ffd8,#0570ee'),'#004570'],
  ['sunset','Sunset',linear(45,'#ffc133,#ff4b63,#9125ef'),'#6e2347'],
  ['orchid','Orchid',linear(90,'#593cff,#ff92ec'),'#39137e'],
  ['citrus','Citrus',linear(130,'#a6fd47,#ffe22a,#ff9523'),'#6d5800'],
];
export const TEXTURES = Object.freeze(Object.fromEntries(rows.map(([id, name, face, shade]) => {
  const side = linear(110, shade + 'bb,' + shade + 'ee') + ',' + face;
  return [id, Object.freeze({ id, name, label: name, preview: face, face, side })];
})));
export const listTextures = () => Object.values(TEXTURES);
