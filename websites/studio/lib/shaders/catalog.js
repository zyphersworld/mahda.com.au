// Fill registry. Plain data plus original fragment source. No DOM on load.
import { publicFill, checkFill } from './format.js?v=9c3b0e2';
import { FILL as velvetInkFlow } from './fills/velvet-ink-flow.js?v=9c3b0e2';
import { FILL as southernAurora } from './fills/southern-aurora.js?v=9c3b0e2';
import { FILL as speedwayTrackLights } from './fills/speedway-track-lights.js?v=9c3b0e2';
import { FILL as amethystFacets } from './fills/amethyst-facets.js?v=9c3b0e2';
import { FILL as bioluminescentCells } from './fills/bioluminescent-cells.js?v=9c3b0e2';
import { FILL as stainedQuartz } from './fills/stained-quartz.js?v=9c3b0e2';
import { FILL as linenWeave } from './fills/linen-weave.js?v=9c3b0e2';
import { FILL as deckleRagPaper } from './fills/deckle-rag-paper.js?v=9c3b0e2';
import { FILL as tartanLoom } from './fills/tartan-loom.js?v=9c3b0e2';
import { FILL as crtPhosphorScan } from './fills/crt-phosphor-scan.js?v=9c3b0e2';
import { FILL as vhfSignalDrift } from './fills/vhf-signal-drift.js?v=9c3b0e2';
import { FILL as deepNebulaVeil } from './fills/deep-nebula-veil.js?v=9c3b0e2';
import { FILL as orbitalStarfield } from './fills/orbital-starfield.js?v=9c3b0e2';
import { FILL as speedwayDirtSpray } from './fills/speedway-dirt-spray.js?v=9c3b0e2';
import { FILL as speedwayHeatHaze } from './fills/speedway-heat-haze.js?v=9c3b0e2';
import { FILL as sumiWash } from './fills/sumi-wash.js?v=9c3b0e2';
import { FILL as marbledIndigo } from './fills/marbled-indigo.js?v=9c3b0e2';
import { FILL as solarCurtain } from './fills/solar-curtain.js?v=9c3b0e2';
import { FILL as prismCausticVeil } from './fills/prism-caustic-veil.js?v=9c3b0e2';
import { FILL as liquidTopo } from './fills/liquid-topo.js?v=9c3b0e2';
import { FILL as basaltDrift } from './fills/basalt-drift.js?v=9c3b0e2';
import { FILL as silkTurbulence } from './fills/silk-turbulence.js?v=9c3b0e2';
import { FILL as southernOceanCaustics } from './fills/southern-ocean-caustics.js?v=9c3b0e2';
import { FILL as tidalGlass } from './fills/tidal-glass.js?v=9c3b0e2';
import { FILL as rainOnSlate } from './fills/rain-on-slate.js?v=9c3b0e2';
import { FILL as obsidianTorus } from './fills/obsidian-torus.js?v=9c3b0e2';
import { FILL as softMetaballs } from './fills/soft-metaballs.js?v=9c3b0e2';
import { FILL as monolithRidges } from './fills/monolith-ridges.js?v=9c3b0e2';
import { FILL as coastalSquall } from './fills/coastal-squall.js?v=9c3b0e2';
import { FILL as goldenCumulus } from './fills/golden-cumulus.js?v=9c3b0e2';
import { FILL as seaFogBank } from './fills/sea-fog-bank.js?v=9c3b0e2';
import { FILL as forgeEmbers } from './fills/forge-embers.js?v=9c3b0e2';
import { FILL as solarPlasma } from './fills/solar-plasma.js?v=9c3b0e2';
import { FILL as campfireRibbon } from './fills/campfire-ribbon.js?v=9c3b0e2';
import { FILL as juliaSilk } from './fills/julia-silk.js?v=9c3b0e2';
import { FILL as kaleidoscopeBloom } from './fills/kaleidoscope-bloom.js?v=9c3b0e2';

const PALETTE_OPTIONS = [['slate', 'Slate'], ['ocean', 'Ocean'], ['gold', 'Gold'], ['plum', 'Plum']];

const LEGACY_FALLBACK = Object.freeze({
  studio: 'radial-gradient(ellipse at 90% 10%, #405a68, transparent 66%), linear-gradient(100deg, #14202b, #14202b)',
  tide: 'linear-gradient(158deg, #14202b 15%, #405a68 46%, #6b8c83 53%, #405a68 58%, #14202b 85%)',
  aurora: 'radial-gradient(ellipse at 90% 20%, #6b8c83, transparent 40%), radial-gradient(ellipse at 65% 70%, #405a68, transparent 58%)',
  signal: 'linear-gradient(125deg, #14202b 14%, #405a68 49%, #6b8c83 51%, #405a68 53%, #14202b 83%)',
  prism: 'linear-gradient(35deg, transparent 40%, #6b8c83 41%, transparent 66%), linear-gradient(145deg, #14202b 20%, #405a68 48%, #14202b 70%)',
  contour: 'repeating-radial-gradient(ellipse at 68% 44%, #14202b 0 15px, #405a68 24px, #14202b 32px)',
  embers: 'radial-gradient(circle at 18% 35%, #6b8c83, transparent 15%), radial-gradient(circle at 45% 65%, #405a68, transparent 25%), radial-gradient(circle at 80% 30%, #405a68, transparent 22%)',
  nebula: 'radial-gradient(ellipse at 70% 25%, #405a68, transparent 58%), radial-gradient(ellipse at 28% 68%, #6b8c83, transparent 45%)',
  waveform: 'linear-gradient(166deg, #14202b 24%, #405a68 48%, #6b8c83 51%, #14202b 62%)',
  sunburst: 'radial-gradient(circle at 70% 44%, #14202b 7%, #6b8c83 18%, #405a68 23%, transparent 43%)',
});

const LEGACY_META = Object.freeze({
  studio: { name: 'Studio paper', group: 'Classic materials', tags: ['paper', 'calm', 'studio'] },
  tide: { name: 'Tidal silk', group: 'Classic materials', tags: ['tide', 'silk', 'calm'] },
  aurora: { name: 'Aurora ribbons', group: 'Classic materials', tags: ['aurora', 'ribbons', 'light'] },
  signal: { name: 'Broadcast signal', group: 'Classic materials', tags: ['broadcast', 'signal', 'studio'] },
  prism: { name: 'Prismatic glass', group: 'Classic materials', tags: ['prism', 'glass', 'light'] },
  contour: { name: 'Contour map', group: 'Classic materials', tags: ['contour', 'map', 'lines'] },
  embers: { name: 'Floating lanterns', group: 'Classic materials', tags: ['lanterns', 'embers', 'glow'] },
  nebula: { name: 'Deep space mist', group: 'Classic materials', tags: ['nebula', 'space', 'mist'] },
  waveform: { name: 'Soundwave', group: 'Classic materials', tags: ['wave', 'sound', 'line'] },
  sunburst: { name: 'Solar halo', group: 'Classic materials', tags: ['sun', 'halo', 'light'] },
});

const LEGACY_PARAMS = Object.freeze([
  { key: 'intensity', label: 'Strength', type: 'range', min: 0, max: 1, step: 0.05, default: 0.55 },
  { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
  { key: 'palette', label: 'Colours', type: 'select', options: PALETTE_OPTIONS, default: 'slate' },
  { key: 'motion', label: 'Moving', type: 'toggle', default: false },
]);

function legacyItem(id) {
  const meta = LEGACY_META[id];
  return {
    id,
    name: meta.name,
    group: meta.group,
    tags: [...meta.tags],
    params: LEGACY_PARAMS.map((param) => ({ ...param, options: param.options ? param.options.map((option) => [...option]) : undefined })),
    variations: [
      { id: `${id}-slate`, name: 'Slate still', values: { palette: 'slate', intensity: 0.55, speed: 0.5, motion: false } },
      { id: `${id}-ocean`, name: 'Ocean glow', values: { palette: 'ocean', intensity: 0.75, speed: 0.45, motion: true } },
      { id: `${id}-gold`, name: 'Gold evening', values: { palette: 'gold', intensity: 0.7, speed: 0.4, motion: false } },
    ],
    fallback: LEGACY_FALLBACK[id],
    label: meta.name,
    preset: id,
    palettes: PALETTE_OPTIONS.map(([value]) => value),
    legacy: true,
  };
}

export const FILLS = Object.freeze([
  velvetInkFlow, southernAurora, speedwayTrackLights,
  amethystFacets, bioluminescentCells, stainedQuartz,
  linenWeave, deckleRagPaper, tartanLoom,
  crtPhosphorScan, vhfSignalDrift,
  deepNebulaVeil, orbitalStarfield,
  speedwayDirtSpray, speedwayHeatHaze,
  // Batch 2: fluid and ink, aurora and light, domain-warped noise, water and caustics.
  sumiWash, marbledIndigo, solarCurtain,
  prismCausticVeil, liquidTopo, basaltDrift,
  silkTurbulence, southernOceanCaustics, tidalGlass,
  rainOnSlate,
  // Batch 3: raymarched forms, clouds and weather, fire and plasma, fractals.
  obsidianTorus, softMetaballs, monolithRidges,
  coastalSquall, goldenCumulus, seaFogBank,
  forgeEmbers, solarPlasma, campfireRibbon,
  juliaSilk, kaleidoscopeBloom,
].map((fill) => {
  checkFill(fill);
  return fill;
}));

const FILL_MAP = new Map(FILLS.map((fill) => [fill.id, fill]));

export function getFill(id) {
  return typeof id === 'string' ? FILL_MAP.get(id) || null : null;
}

export function listFills() {
  return FILLS.map(publicFill);
}

export function listLegacyMaterials(presetIds) {
  return presetIds.map(legacyItem);
}

export function listCatalog(presetIds) {
  return [...listLegacyMaterials(presetIds), ...listFills()];
}
