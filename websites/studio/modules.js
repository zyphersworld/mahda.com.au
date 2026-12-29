// Uses Saoirse's modules (studio-lab/motion, /shaders, /document, /assets) when they are in the
// repo, and the small stand-ins in ./standins/ until then. See studio-lab/CONTRACT.md.
import * as motionStandIn from './standins/motion.js?v=30482f9';
import * as shaderStandIn from './standins/shader.js?v=30482f9';
import { TEXTURES } from './textures.js?v=30482f9';

async function tryImport(path) {
  try { return await import(path); } catch { return null; }
}

export async function loadModules() {
  const [motion, shaders, document, catalog, assetRender] = await Promise.all([
    tryImport('./lib/motion/director.js?v=30482f9'),
    tryImport('./lib/shaders/material.js?v=30482f9'),
    tryImport('./lib/document/document.js?v=30482f9'),
    tryImport('./lib/assets/catalog.js?v=30482f9'),
    tryImport('./lib/assets/render.js?v=30482f9'),
  ]);
  const m = motion?.createDirector ? motion : motionStandIn;
  return {
    // One shape for both: { play, pause, seek(ms), finish, duration, destroy }
    timeline(scope, cues, { reducedMotion, onUpdate, onError } = {}) {
      const fail = (e) => { console.warn('Motion:', e?.message); onError?.(e); };
      let d;
      try { d = m.createDirector(scope, cues, { reducedMotion, onUpdate, onError: fail }); } catch (e) { fail(e); return null; }
      let duration = 0;
      try { duration = d.durationMs(); } catch (e) { fail(e); /* the scene stays still */ }
      return { play: () => d.play(), pause: () => d.pause(), seek: (ms) => d.seek(ms), finish: () => d.reset(), exit: () => d.exit?.() ?? false, duration, destroy: () => d.dispose() };
    },
    // The motion library: preset and easing names, and the prebuilt scene sequences.
    library: {
      presets: motion?.PRESET_LABELS || { lift: 'Lift', reveal: 'Reveal', settle: 'Settle', fade: 'Fade in' },
      // Each preset's frames, to tell which ones move the layer.
      frames: motion?.PRESETS || {},
      // Scene entrances, and the easings as CSS timing functions for playing them.
      scenes: motion?.SCENE_MOTION || [],
      easingCss: motion?.EASINGS || {},
      // Text animations: whole, by word, by line or by letter, with their own timing.
      text: (motion?.TEXT_ANIMATIONS || []).map(({ id, name, group, split, durationMs, staggerMs, easing }) => ({ id, name, group, split, durationMs, staggerMs, easing })),
      easings: Object.keys(motion?.EASINGS || { gentle: 1, cinematic: 1, spring: 1, linear: 1 }),
      sequences: motion?.SEQUENCE_LABELS || {},
      sequenceCues: motion?.sequenceCues || null,
      validateCues: motion?.validateCues || ((c) => c),
      splits: motion?.graphemeParts ? ['none', 'words', 'graphemes'] : ['none', 'words'],
    },
    assets: catalog?.listAssets && assetRender?.mountAsset ? { list: catalog.listAssets, validate: catalog.validateAsset, mount: assetRender.mountAsset, compose: assetRender.compositionLayers || null } : null,
    shaders: shaders?.createMaterial ? shaders : shaderStandIn,
    // Face textures for 3D text, from Saoirse's ./textures.js: { id: { label, face, side, preview } }.
    textures: TEXTURES,
    document: document?.validateDocument ? document : null,
    using: {
      motion: motion?.createDirector ? 'studio-lab/motion' : 'stand-in',
      shaders: shaders?.createMaterial ? 'studio-lab/shaders' : 'stand-in',
      document: document?.validateDocument ? 'studio-lab/document' : 'container checks only',
    },
  };
}
