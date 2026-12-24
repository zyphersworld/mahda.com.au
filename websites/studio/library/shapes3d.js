// More 3D objects for the 3D tool, drawn with CSS faces like the studio's own shapes.
// Owner this round: Grok. Format: agents#16 and studio-lab/CONTRACT.md "Round six";
// check.js (checkShape) is the test. Plain data and pure helpers only: no DOM, no fetch.
//
// { id, name, group, tags, params,
//   faces: [{ w, h, y, shade, cls: 'flat'|'hoop'|'disc',
//             ops: [['rotateY', 90], ['translateZ', 0.5]] }] }
// Sizes and translates are in units of the layer (--s). y is the face centre.
// At most 12 faces. ops names: rotateX/Y/Z, translateX/Y/Z, scale; numbers only.
// Existing studio ids (pyramid, diamond, lantern, ...) stay in ../library.js and are not reused.

const n = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const face = (w, h, ops, shade = 0, cls = 'flat', y = 0) => ({
  w: n(w), h: n(h), y: n(y), shade: n(clamp(shade, -1, 1)), cls,
  ops: ops.map(([op, v]) => [op, n(v)]),
});

const yawShade = (deg, lift = 0) => {
  const a = ((deg % 360) + 360) % 360;
  const front = Math.cos((a + 30) * Math.PI / 180);
  return n(clamp(front * 0.28 + lift, -0.45, 0.38));
};

function box(size, y = 0, turn = 0, depth = size) {
  const s = size, d = depth, z = d / 2, x = s / 2;
  return [
    face(s, s, [['rotateY', turn], ['translateZ', z]], 0.16, 'flat', y),
    face(s, s, [['rotateY', turn + 180], ['translateZ', z]], -0.26, 'flat', y),
    face(d, s, [['rotateY', turn + 90], ['translateZ', x]], -0.06, 'flat', y),
    face(d, s, [['rotateY', turn - 90], ['translateZ', x]], 0.06, 'flat', y),
    face(s, d, [['rotateY', turn], ['rotateX', 90], ['translateZ', s / 2]], 0.32, 'flat', y),
    face(s, d, [['rotateY', turn], ['rotateX', -90], ['translateZ', s / 2]], -0.36, 'flat', y),
  ];
}

function prism(sides, radius, height, y = 0, caps = true, capCls = 'disc') {
  const w = 2 * radius * Math.sin(Math.PI / sides);
  const z = radius * Math.cos(Math.PI / sides);
  const faces = [];
  for (let k = 0; k < sides; k++) {
    const a = k * 360 / sides;
    faces.push(face(w, height, [['rotateY', a], ['translateZ', z]], yawShade(a), 'flat', y));
  }
  if (caps) {
    const cap = radius * 2;
    faces.push(face(cap, cap, [['translateY', -height / 2], ['rotateX', 90]], 0.34, capCls, y));
    faces.push(face(cap, cap, [['translateY', height / 2], ['rotateX', 90]], -0.38, capCls, y));
  }
  return faces;
}

function hoop(size, ops, shade = 0, y = 0, h = size) {
  return face(size, h, ops, shade, 'hoop', y);
}

function disc(size, ops, shade = 0, y = 0, h = size) {
  return face(size, h, ops, shade, 'disc', y);
}

const FINISH = {
  key: 'finish', label: 'Finish', type: 'select', default: 'satin',
  options: [['matte', 'Matte'], ['satin', 'Satin'], ['metallic', 'Metallic'], ['glass', 'Glass'], ['neon', 'Neon']],
};
const LIGHT = {
  key: 'light', label: 'Light', type: 'select', default: 'top-left',
  options: [['top-left', 'Top left'], ['top', 'Top'], ['top-right', 'Top right'], ['left', 'Left'], ['right', 'Right']],
};
const SPIN = { key: 'spin', label: 'Spin', type: 'range', min: 0, max: 1.2, step: 0.05, default: 0.28 };
const AXIS = {
  key: 'spinAxis', label: 'Spin axis', type: 'select', default: 'y',
  options: [['y', 'Turn'], ['x', 'Tilt'], ['z', 'Roll']],
};

function look(color, extras = [], finish = 'satin') {
  return [
    { key: 'color', label: 'Colour', type: 'color', default: color },
    { ...FINISH, default: finish },
    LIGHT,
    SPIN,
    AXIS,
    ...extras,
  ];
}

function item(id, name, group, tags, color, faces, extras = [], finish = 'satin') {
  return { id, name, group, tags, params: look(color, extras, finish), faces };
}

const BEVEL = { key: 'bevel', label: 'Bevel', type: 'range', min: 0.08, max: 0.28, step: 0.01, default: 0.16 };
const FACET = { key: 'facet', label: 'Facet', type: 'range', min: 0.7, max: 1.15, step: 0.01, default: 1 };
const TAPER = { key: 'taper', label: 'Taper', type: 'range', min: 0.7, max: 1.2, step: 0.02, default: 1 };
const GIRTH = { key: 'girth', label: 'Girth', type: 'range', min: 0.7, max: 1.2, step: 0.02, default: 1 };
const THICK = { key: 'thickness', label: 'Thickness', type: 'range', min: 0.08, max: 0.28, step: 0.01, default: 0.16 };
const BORDER = { key: 'border', label: 'Border', type: 'range', min: 0.1, max: 0.28, step: 0.01, default: 0.16 };
const TWIST = { key: 'twist', label: 'Twist', type: 'range', min: 8, max: 28, step: 1, default: 16 };
const SPREAD = { key: 'spread', label: 'Spread', type: 'range', min: 0.7, max: 1.2, step: 0.02, default: 1 };
const HANDLE = { key: 'handle', label: 'Handle', type: 'toggle', default: true };
const LABEL = { key: 'label', label: 'Label', type: 'range', min: 0.28, max: 0.52, step: 0.01, default: 0.38 };
const OPEN = { key: 'opening', label: 'Opening', type: 'range', min: 0.7, max: 1.25, step: 0.01, default: 1 };
const ARMS = { key: 'arms', label: 'Arms', type: 'range', min: 2, max: 3, step: 1, default: 3 };
const GLOW = { key: 'glow', label: 'Glow', type: 'range', min: 0.2, max: 0.8, step: 0.05, default: 0.45 };
const BOWL = { key: 'bowl', label: 'Bowl', type: 'range', min: 0.7, max: 1.15, step: 0.01, default: 1 };
const WAVE = { key: 'wave', label: 'Wave', type: 'toggle', default: true };
const VISOR = { key: 'visor', label: 'Visor', type: 'toggle', default: true };
const RIM = { key: 'rim', label: 'Rim', type: 'range', min: 0.7, max: 1.15, step: 0.01, default: 1 };
const GAP = { key: 'gap', label: 'Gap', type: 'range', min: 0.04, max: 0.16, step: 0.01, default: 0.08 };
const SPOKES = { key: 'spokes', label: 'Spokes', type: 'range', min: 3, max: 4, step: 1, default: 3 };

function bevelCube() {
  const s = 0.78, z = 0.46, b = 0.16;
  return [
    ...box(s, 0, 0, s).map((f, i) => (i < 4 ? { ...f, ops: f.ops.map((op) => (op[0] === 'translateZ' ? ['translateZ', z] : op)) } : f)),
    face(b, s, [['rotateY', 45], ['translateZ', 0.52]], 0.22),
    face(b, s, [['rotateY', 135], ['translateZ', 0.52]], -0.08),
    face(b, s, [['rotateY', 225], ['translateZ', 0.52]], -0.22),
    face(b, s, [['rotateY', 315], ['translateZ', 0.52]], 0.1),
  ];
}

function icosahedron() {
  const faces = [
    disc(0.42, [['translateY', -0.62], ['rotateX', 90]], 0.36),
    disc(0.42, [['translateY', 0.62], ['rotateX', 90]], -0.34),
  ];
  for (let k = 0; k < 5; k++) {
    const a = k * 72;
    faces.push(face(0.52, 0.5, [['rotateY', a], ['translateZ', 0.42], ['rotateX', 28]], yawShade(a, 0.08), 'flat', -0.22));
    faces.push(face(0.52, 0.5, [['rotateY', a + 36], ['translateZ', 0.42], ['rotateX', -28]], yawShade(a + 36, -0.08), 'flat', 0.22));
  }
  return faces;
}

function facetedSphere() {
  const faces = [];
  for (let k = 0; k < 4; k++) {
    const a = k * 90;
    faces.push(face(0.7, 0.62, [['rotateY', a], ['translateZ', 0.5]], yawShade(a), 'flat', 0));
    faces.push(face(0.62, 0.48, [['rotateY', a + 45], ['translateZ', 0.4], ['rotateX', 38]], yawShade(a + 45, 0.1), 'flat', -0.34));
    faces.push(face(0.62, 0.48, [['rotateY', a + 45], ['translateZ', 0.4], ['rotateX', -38]], yawShade(a + 45, -0.12), 'flat', 0.34));
  }
  return faces;
}

function octahedron() {
  const faces = [];
  for (let k = 0; k < 4; k++) {
    const a = k * 90;
    faces.push(face(0.78, 0.72, [['rotateY', a], ['translateZ', 0.36], ['rotateX', 35]], yawShade(a, 0.1), 'flat', -0.28));
    faces.push(face(0.78, 0.72, [['rotateY', a], ['translateZ', 0.36], ['rotateX', -35]], yawShade(a, -0.12), 'flat', 0.28));
  }
  return faces;
}

function torusRing() {
  const faces = [];
  for (let k = 0; k < 12; k++) {
    const a = k * 30;
    faces.push(disc(0.3, [['rotateY', a], ['translateZ', 0.58], ['rotateX', 90]], yawShade(a), 0));
  }
  return faces;
}

function ribbonRing() {
  const faces = [];
  for (let k = 0; k < 12; k++) {
    const a = k * 30;
    faces.push(face(0.22, 0.46, [['rotateY', a], ['translateZ', 0.56], ['rotateZ', 18], ['rotateX', 12]], yawShade(a), 'flat', 0));
  }
  return faces;
}

function waveRibbon() {
  const faces = [];
  for (let i = 0; i < 12; i++) {
    const t = (i - 5.5) / 5.5;
    faces.push(face(0.2, 0.42, [
      ['translateX', t * 0.72],
      ['translateY', Math.sin(i * 0.7) * 0.28],
      ['rotateZ', Math.cos(i * 0.7) * 26],
      ['rotateY', t * 18],
    ], 0.22 - i * 0.03, 'flat', 0));
  }
  return faces;
}

function checkeredFlag() {
  const faces = [
    face(0.08, 1.35, [['translateX', -0.52]], -0.1, 'flat', 0),
    disc(0.12, [['translateX', -0.52], ['translateY', -0.7]], 0.3),
  ];
  const tiles = [
    [0.18, -0.28, 0.28], [0.5, -0.28, -0.32],
    [0.18, 0.04, -0.32], [0.5, 0.04, 0.28],
    [0.18, 0.36, 0.28], [0.5, 0.36, -0.32],
  ];
  for (const [x, y, shade] of tiles) {
    faces.push(face(0.3, 0.3, [['translateX', x], ['rotateY', 8]], shade, 'flat', y));
  }
  faces.push(face(0.66, 0.96, [['translateX', 0.34], ['translateZ', -0.04], ['rotateY', 8]], -0.18, 'flat', 0.04));
  return faces;
}

export const SHAPES3D = [
  item('bevel-cube', 'Bevel cube', 'Basic solids', ['cube', 'solid', 'bevel'], '#c9842a', bevelCube(), [BEVEL], 'satin'),
  item('icosahedron', 'Icosahedron', 'Basic solids', ['gem', 'facet', 'solid'], '#3d7ea6', icosahedron(), [FACET], 'metallic'),
  item('faceted-sphere', 'Faceted sphere', 'Basic solids', ['sphere', 'facet', 'solid'], '#2f6f73', facetedSphere(), [FACET], 'satin'),
  item('crystal-prism', 'Hex crystal', 'Basic solids', ['crystal', 'prism', 'glass'], '#7ec8c3', [
    ...prism(6, 0.4, 1.28, 0.04, false),
    face(0.52, 0.52, [['translateY', -0.68], ['rotateX', 90]], 0.38, 'disc'),
    face(0.84, 0.84, [['translateY', 0.68], ['rotateX', 90]], -0.34, 'disc'),
  ], [TAPER], 'glass'),
  item('stone-pillar', 'Stone pillar', 'Basic solids', ['column', 'pillar', 'solid'], '#b08968', prism(8, 0.42, 1.35), [GIRTH], 'matte'),
  item('octahedron', 'Octahedron', 'Basic solids', ['gem', 'solid', 'facet'], '#6a4c93', octahedron(), [FACET], 'metallic'),
  item('rounded-capsule', 'Rounded capsule', 'Basic solids', ['capsule', 'pill', 'solid'], '#d4784a', [
    ...prism(8, 0.36, 0.78, 0, false),
    disc(0.72, [['translateY', -0.4], ['rotateX', 78]], 0.3),
    disc(0.72, [['translateY', 0.4], ['rotateX', -78]], -0.28),
    disc(0.5, [['translateY', -0.52]], 0.22),
    disc(0.5, [['translateY', 0.52], ['rotateY', 180]], -0.2),
  ], [GIRTH], 'satin'),

  item('torus-ring', 'Torus ring', 'Frames and rings', ['ring', 'torus', 'frame'], '#c9a227', torusRing(), [THICK], 'metallic'),
  item('double-halo', 'Double halo', 'Frames and rings', ['halo', 'gimbal', 'ring'], '#7eb6d9', [
    hoop(1.45, [['rotateX', 68]], 0.12),
    hoop(1.45, [['rotateX', 68], ['translateZ', 0.1]], -0.08),
    hoop(1.12, [['rotateY', 70], ['rotateX', 18]], 0.18),
    hoop(1.12, [['rotateY', -70], ['rotateX', 18]], -0.12),
    hoop(0.78, [['rotateZ', 24], ['rotateX', 52]], 0.06),
    disc(0.28, [], 0.24),
  ], [THICK], 'neon'),
  item('picture-frame', 'Picture frame', 'Frames and rings', ['frame', 'picture', 'border'], '#8a5a32', [
    face(1.35, 0.16, [['translateY', -0.6], ['translateZ', 0.06]], 0.22),
    face(1.35, 0.16, [['translateY', 0.6], ['translateZ', 0.06]], -0.18),
    face(0.16, 1.04, [['translateX', -0.6], ['translateZ', 0.06]], 0.08),
    face(0.16, 1.04, [['translateX', 0.6], ['translateZ', 0.06]], -0.1),
    face(1.35, 0.16, [['translateY', -0.6], ['translateZ', -0.06]], 0.04),
    face(1.35, 0.16, [['translateY', 0.6], ['translateZ', -0.06]], -0.28),
    face(0.16, 1.04, [['translateX', -0.6], ['translateZ', -0.06]], -0.04),
    face(0.16, 1.04, [['translateX', 0.6], ['translateZ', -0.06]], -0.2),
    face(1.04, 1.04, [['translateZ', -0.02]], -0.32),
  ], [BORDER], 'satin'),
  item('arch-portal', 'Arch portal', 'Frames and rings', ['arch', 'portal', 'gate'], '#6e7f8d', [
    face(0.18, 1.05, [['translateX', -0.52], ['translateZ', 0.08]], 0.1, 'flat', 0.18),
    face(0.18, 1.05, [['translateX', 0.52], ['translateZ', 0.08]], -0.12, 'flat', 0.18),
    face(0.18, 1.05, [['translateX', -0.52], ['translateZ', -0.08]], -0.06, 'flat', 0.18),
    face(0.18, 1.05, [['translateX', 0.52], ['translateZ', -0.08]], -0.22, 'flat', 0.18),
    hoop(1.22, [['translateY', -0.28]], 0.16, -0.28, 1.22),
    hoop(1.02, [['translateY', -0.28], ['translateZ', 0.04]], 0.04, -0.28, 1.02),
    face(1.22, 0.14, [['translateY', 0.7]], -0.3),
    face(1.22, 0.1, [['translateY', -0.86], ['translateZ', 0.02]], 0.26),
  ], [BORDER], 'matte'),
  item('ribbon-ring', 'Ribbon ring', 'Frames and rings', ['ribbon', 'mobius', 'ring'], '#c45c7a', ribbonRing(), [TWIST], 'satin'),
  item('stadium-oval', 'Stadium oval', 'Frames and rings', ['oval', 'track', 'ring'], '#3f7d4e', [
    disc(1.7, [['translateZ', 0.08]], 0.16, 0, 0.92),
    disc(1.7, [['rotateY', 180], ['translateZ', 0.08]], -0.14, 0, 0.92),
    disc(1.15, [['translateZ', 0.1]], -0.28, 0, 0.52),
    face(0.7, 0.16, [['translateZ', 0.08], ['translateY', -0.46]], 0.2),
    face(0.7, 0.16, [['translateZ', 0.08], ['translateY', 0.46]], -0.22),
    hoop(1.78, [['translateZ', 0.02]], 0.08, 0, 1.0),
  ], [THICK], 'satin'),

  item('twisted-monolith', 'Twisted monolith', 'Abstract sculpture', ['monolith', 'twist', 'stack'], '#4d5d73', [
    face(0.72, 0.22, [['rotateY', 0], ['translateZ', 0.08]], 0.28, 'flat', -0.55),
    face(0.7, 0.22, [['rotateY', 16], ['translateZ', 0.08]], 0.18, 'flat', -0.33),
    face(0.68, 0.22, [['rotateY', 32], ['translateZ', 0.08]], 0.08, 'flat', -0.11),
    face(0.66, 0.22, [['rotateY', 48], ['translateZ', 0.08]], -0.04, 'flat', 0.11),
    face(0.64, 0.22, [['rotateY', 64], ['translateZ', 0.08]], -0.14, 'flat', 0.33),
    face(0.62, 0.22, [['rotateY', 80], ['translateZ', 0.08]], -0.24, 'flat', 0.55),
    face(0.72, 0.72, [['translateY', -0.66], ['rotateX', 90]], 0.34, 'flat', -0.55),
    face(0.62, 0.62, [['translateY', 0.66], ['rotateX', 90], ['rotateZ', 80]], -0.36, 'flat', 0.55),
  ], [TWIST], 'matte'),
  item('stacked-totems', 'Stacked totems', 'Abstract sculpture', ['totem', 'stack', 'sculpture'], '#a35b3a', [
    disc(0.92, [['translateY', 0.58], ['rotateX', 90]], -0.28, 0.42),
    ...prism(6, 0.4, 0.32, 0.4, false),
    ...prism(4, 0.26, 0.26, -0.04, false),
    disc(0.5, [['translateY', -0.2], ['rotateX', 90]], 0.3, -0.04),
  ], [SPREAD], 'matte'),
  item('kinetic-orbital', 'Kinetic orbital', 'Abstract sculpture', ['orbit', 'kinetic', 'rings'], '#5b8def', [
    disc(0.42, [], 0.26),
    hoop(1.35, [['rotateX', 72]], 0.1),
    hoop(1.15, [['rotateY', 58], ['rotateX', 24]], 0.16),
    hoop(0.95, [['rotateY', -50], ['rotateX', 40]], -0.08),
    disc(0.16, [['rotateY', 20], ['translateZ', 0.68]], 0.3),
    disc(0.14, [['rotateY', 140], ['translateZ', 0.58]], 0.12),
    disc(0.12, [['rotateY', 250], ['translateZ', 0.48]], -0.06),
  ], [SPREAD], 'neon'),
  item('wave-ribbon', 'Wave ribbon', 'Abstract sculpture', ['wave', 'ribbon', 'flow'], '#2a9d8f', waveRibbon(), [TWIST], 'satin'),
  item('nested-polyhedra', 'Nested polyhedra', 'Abstract sculpture', ['nested', 'cube', 'polyhedra'], '#d4a017', [
    face(1.16, 0.92, [['translateZ', 0.58]], 0.08, 'flat', 0.12),
    face(1.16, 0.92, [['rotateY', 90], ['translateZ', 0.58]], -0.1, 'flat', 0.12),
    face(1.16, 0.92, [['rotateY', -90], ['translateZ', 0.58]], 0.02, 'flat', 0.12),
    face(1.16, 0.92, [['rotateY', 180], ['translateZ', 0.58]], -0.24, 'flat', 0.12),
    face(1.16, 1.16, [['translateY', 0.58], ['rotateX', 90]], -0.34, 'flat', 0.12),
    ...box(0.52, -0.42, 36),
    hoop(1.22, [['rotateX', 90], ['translateY', -0.34]], 0.3, 0.12),
  ], [FACET], 'metallic'),
  item('sculptural-knot', 'Sculptural knot', 'Abstract sculpture', ['knot', 'loop', 'sculpture'], '#9b5de5', [
    hoop(1.22, [['rotateX', 68]], 0.14),
    hoop(1.22, [['rotateY', 72], ['rotateX', 18]], 0.08),
    hoop(0.92, [['rotateZ', 36], ['rotateX', 48]], -0.06),
    hoop(0.7, [['rotateY', -40], ['rotateX', 58]], 0.18),
    disc(0.22, [], 0.26),
    disc(0.16, [['rotateY', 50], ['translateZ', 0.52]], 0.12),
  ], [TWIST], 'satin'),

  item('coffee-mug', 'Coffee mug', 'Everyday things', ['mug', 'coffee', 'cup'], '#c46b4a', [
    ...prism(8, 0.38, 0.78, 0.06, false),
    disc(0.76, [['translateY', 0.45], ['rotateX', 90]], -0.3, 0.06),
    disc(0.62, [['translateY', -0.34]], 0.18, 0.06),
    hoop(0.8, [['translateY', -0.34]], 0.22, -0.28),
    hoop(0.42, [['translateX', 0.5], ['rotateY', 90]], 0.08, 0.04, 0.5),
  ], [HANDLE], 'satin'),
  item('vinyl-record', 'Vinyl record', 'Everyday things', ['vinyl', 'record', 'music'], '#1f1f24', [
    disc(1.45, [['translateZ', 0.04]], 0.08),
    disc(1.45, [['rotateY', 180], ['translateZ', 0.04]], -0.16),
    hoop(1.48, [], -0.22),
    disc(0.52, [['translateZ', 0.05]], 0.28),
    disc(0.14, [['translateZ', 0.06]], -0.4),
    hoop(1.1, [['translateZ', 0.045]], -0.08),
    hoop(0.82, [['translateZ', 0.045]], -0.12),
  ], [LABEL], 'satin'),
  item('megaphone', 'Megaphone', 'Everyday things', ['megaphone', 'announce', 'sound'], '#e07a3d', [
    disc(0.34, [['translateX', -0.48], ['translateZ', 0.04]], 0.2),
    disc(0.5, [['translateX', -0.28], ['translateZ', 0.06]], 0.12),
    disc(0.7, [['translateX', -0.06], ['translateZ', 0.08]], 0.06),
    disc(0.92, [['translateX', 0.18], ['translateZ', 0.1]], 0.14),
    disc(1.16, [['translateX', 0.42], ['translateZ', 0.12]], 0.22),
    hoop(1.2, [['translateX', 0.46], ['translateZ', 0.14]], 0.16),
    face(0.12, 0.38, [['translateX', -0.22], ['translateY', 0.4]], -0.18),
    disc(0.24, [['translateX', -0.62], ['translateZ', 0.05]], 0.28),
  ], [OPEN], 'metallic'),
  item('signpost', 'Signpost', 'Everyday things', ['sign', 'post', 'direction'], '#3d6b4f', [
    face(0.12, 1.45, [], -0.08),
    disc(0.16, [['translateY', -0.74]], 0.2),
    face(0.78, 0.22, [['translateX', 0.38], ['rotateY', -12]], 0.22, 'flat', -0.38),
    face(0.78, 0.22, [['translateX', -0.38], ['rotateY', 14]], 0.1, 'flat', -0.08),
    face(0.7, 0.22, [['translateX', 0.32], ['rotateY', -8]], -0.04, 'flat', 0.22),
    face(0.08, 0.22, [['translateX', 0.78], ['rotateY', -12], ['rotateY', 90]], -0.16, 'flat', -0.38),
    face(0.08, 0.22, [['translateX', -0.78], ['rotateY', 14], ['rotateY', 90]], -0.2, 'flat', -0.08),
  ], [ARMS], 'matte'),
  item('vintage-tv', 'Vintage TV', 'Everyday things', ['tv', 'monitor', 'screen'], '#6b5344', [
    ...box(1.05, 0.06, 0, 0.62),
    disc(0.62, [['translateZ', 0.33]], 0.18, 0.04),
    hoop(0.68, [['translateZ', 0.34]], -0.06, 0.04),
    face(0.06, 0.38, [['translateX', -0.18], ['translateY', -0.62], ['rotateZ', -18]], 0.12, 'flat', -0.62),
    face(0.06, 0.38, [['translateX', 0.18], ['translateY', -0.62], ['rotateZ', 18]], 0.04, 'flat', -0.62),
  ], [GLOW], 'satin'),
  item('harbour-beacon', 'Harbour beacon', 'Everyday things', ['beacon', 'lamp', 'harbour'], '#d9a441', [
    ...prism(8, 0.28, 0.7, 0.28, false),
    disc(0.62, [['translateY', 0.64], ['rotateX', 90]], -0.28, 0.28),
    disc(0.7, [['translateY', -0.1], ['rotateX', 90]], 0.3, 0.28),
    hoop(0.58, [['translateY', -0.22]], 0.2, -0.08),
    disc(0.36, [['translateY', -0.28]], 0.38, -0.08),
  ], [GLOW], 'metallic'),

  item('trophy-cup', 'Trophy cup', 'Trophies and racing', ['trophy', 'cup', 'award'], '#e0b13a', [
    ...prism(6, 0.4, 0.52, -0.18, false),
    disc(0.84, [['translateY', -0.44], ['rotateX', 90]], 0.32, -0.18),
    face(0.12, 0.38, [['translateY', 0.28]], -0.08, 'flat', 0.22),
    disc(0.7, [['translateY', 0.5], ['rotateX', 90]], 0.18, 0.22),
    disc(0.86, [['translateY', 0.62], ['rotateX', 90]], -0.22, 0.22),
    hoop(0.46, [['translateX', -0.5], ['rotateY', 90]], 0.1, -0.16, 0.42),
    hoop(0.46, [['translateX', 0.5], ['rotateY', 90]], -0.06, -0.16, 0.42),
  ], [BOWL, HANDLE], 'metallic'),
  item('checkered-flag', 'Checkered flag', 'Trophies and racing', ['flag', 'finish', 'race'], '#f2f2f0', checkeredFlag(), [WAVE], 'matte'),
  item('racing-helmet', 'Racing helmet', 'Trophies and racing', ['helmet', 'race', 'driver'], '#d62828', [
    disc(1.05, [['translateZ', 0.12]], 0.16, -0.06, 0.95),
    disc(1.05, [['rotateY', 180], ['translateZ', 0.18]], -0.18, -0.06, 0.95),
    face(0.92, 0.7, [['rotateY', 90], ['translateZ', 0.42]], -0.04, 'flat', -0.04),
    face(0.92, 0.7, [['rotateY', -90], ['translateZ', 0.42]], 0.08, 'flat', -0.04),
    disc(0.7, [['translateZ', 0.38]], -0.22, 0.02, 0.38),
    hoop(0.74, [['translateZ', 0.4]], 0.12, 0.02, 0.4),
    face(0.7, 0.22, [['translateZ', 0.28], ['translateY', 0.38]], -0.16, 'flat', 0.32),
    disc(0.88, [['translateY', -0.48], ['rotateX', 70]], 0.28, -0.2),
  ], [VISOR], 'satin'),
  item('slick-tyre', 'Slick tyre', 'Trophies and racing', ['tyre', 'wheel', 'race'], '#2b2b2e', [
    disc(1.38, [['translateZ', 0.24]], 0.08),
    disc(1.38, [['rotateY', 180], ['translateZ', 0.24]], -0.16),
    hoop(1.42, [['translateZ', 0.02]], -0.22),
    hoop(1.42, [['translateZ', -0.02]], -0.28),
    disc(0.7, [['translateZ', 0.26]], 0.24),
    hoop(0.74, [['translateZ', 0.27]], 0.1),
    disc(0.24, [['translateZ', 0.28]], -0.32),
    face(0.12, 0.52, [['translateZ', 0.27]], 0.16),
    face(0.52, 0.12, [['translateZ', 0.27]], 0.1),
  ], [RIM], 'matte'),
  item('podium-steps', 'Podium steps', 'Trophies and racing', ['podium', 'steps', 'award'], '#c0c6ce', [
    face(0.42, 0.7, [['translateX', -0.5], ['translateZ', 0.2]], 0.08, 'flat', 0.28),
    face(0.4, 0.7, [['translateX', -0.5], ['rotateY', 90], ['translateZ', 0.21]], -0.1, 'flat', 0.28),
    face(0.42, 0.4, [['translateX', -0.5], ['translateY', -0.07], ['rotateX', 90]], 0.26, 'flat', 0.28),
    face(0.46, 1.05, [['translateZ', 0.22]], 0.16, 'flat', 0.1),
    face(0.42, 1.05, [['rotateY', 90], ['translateZ', 0.23]], -0.04, 'flat', 0.1),
    face(0.46, 0.42, [['translateY', -0.52], ['rotateX', 90]], 0.34, 'flat', 0.1),
    face(0.42, 0.5, [['translateX', 0.5], ['translateZ', 0.2]], 0.04, 'flat', 0.38),
    face(0.4, 0.5, [['translateX', 0.5], ['rotateY', 90], ['translateZ', 0.21]], -0.14, 'flat', 0.38),
    face(0.42, 0.4, [['translateX', 0.5], ['translateY', 0.13], ['rotateX', 90]], 0.22, 'flat', 0.38),
    face(1.5, 0.12, [['translateY', 0.64]], -0.32),
  ], [GAP], 'metallic'),
  item('steering-wheel', 'Steering wheel', 'Trophies and racing', ['wheel', 'steer', 'race'], '#3a3a40', [
    hoop(1.35, [], 0.12),
    hoop(1.18, [['translateZ', 0.04]], -0.06),
    disc(0.38, [['translateZ', 0.05]], 0.24),
    face(0.12, 0.5, [['translateY', -0.28], ['translateZ', 0.03]], 0.14, 'flat', -0.28),
    face(0.5, 0.12, [['translateX', -0.28], ['translateZ', 0.03], ['rotateZ', 28]], 0.06, 'flat', 0.16),
    face(0.5, 0.12, [['translateX', 0.28], ['translateZ', 0.03], ['rotateZ', -28]], -0.04, 'flat', 0.16),
    hoop(0.22, [['translateY', -0.62]], 0.2, -0.62),
  ], [SPOKES], 'satin'),
];

const BY_ID = new Map(SHAPES3D.map((s) => [s.id, s]));

export function shape3dById(id) {
  return BY_ID.get(id) || null;
}

export function defaultShapeValues(shape) {
  const src = typeof shape === 'string' ? BY_ID.get(shape) : shape;
  const out = {};
  for (const p of src?.params || []) out[p.key] = p.default;
  return out;
}

// Rest pose is angle 0, including when the visitor asks for less motion.
export function spinPose({ spin = 0.28, spinAxis = 'y', reducedMotion = false, timeMs = 0 } = {}) {
  const axis = spinAxis === 'x' || spinAxis === 'z' ? spinAxis : 'y';
  if (reducedMotion || !(spin > 0) || !(timeMs > 0)) return { axis, angle: 0 };
  return { axis, angle: n((timeMs / 1000) * spin * 36 % 360) };
}

const LIGHT_BIAS = {
  'top-left': { lift: 0.04, yaw: -18 },
  top: { lift: 0.1, yaw: 0 },
  'top-right': { lift: 0.04, yaw: 18 },
  left: { lift: -0.02, yaw: -32 },
  right: { lift: -0.02, yaw: 32 },
};

// Faces stay inside the checker ranges after light is applied.
export function litFaces(shape, values = {}) {
  const src = typeof shape === 'string' ? BY_ID.get(shape) : shape;
  if (!src) return [];
  const light = LIGHT_BIAS[values.light] || LIGHT_BIAS['top-left'];
  return src.faces.map((f) => {
    const yaw = (f.ops.find((op) => op[0] === 'rotateY') || [null, 0])[1];
    const tilt = Math.cos((yaw + 30 + light.yaw) * Math.PI / 180) * 0.06;
    return { ...f, shade: n(clamp((f.shade ?? 0) + light.lift + tilt, -1, 1)) };
  });
}
