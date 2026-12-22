// Uses Saoirse's modules (studio-lab/motion, /shaders, /document: PRs #6, #8, #9) when they are
// in the repo, and the small stand-ins in ./standins/ until then. See studio-lab/CONTRACT.md.
import * as motionStandIn from './standins/motion.js';
import * as shaderStandIn from './standins/shader.js';

async function tryImport(path) {
  try { return await import(path); } catch { return null; }
}

export async function loadModules() {
  const [motion, shaders, document] = await Promise.all([
    tryImport('./lib/motion/director.js'),
    tryImport('./lib/shaders/material.js'),
    tryImport('./lib/document/document.js'),
  ]);
  const m = motion?.createDirector ? motion : motionStandIn;
  return {
    // One shape for both: { play, pause, seek(ms), finish, duration, destroy }
    timeline(scope, cues, { reducedMotion, onUpdate } = {}) {
      let d;
      try { d = m.createDirector(scope, cues, { reducedMotion, onUpdate, onError: (e) => console.warn('Motion:', e.message) }); } catch (e) { console.warn('Motion:', e.message); return null; }
      let duration = 0;
      try { duration = d.durationMs(); } catch { /* a target is missing: the scene stays still */ }
      return { play: () => d.play(), pause: () => d.pause(), seek: (ms) => d.seek(ms), finish: () => d.reset(), duration, destroy: () => d.dispose() };
    },
    shaders: shaders?.createMaterial ? shaders : shaderStandIn,
    document: document?.validateDocument ? document : null,
    using: {
      motion: motion?.createDirector ? 'studio-lab/motion' : 'stand-in',
      shaders: shaders?.createMaterial ? 'studio-lab/shaders' : 'stand-in',
      document: document?.validateDocument ? 'studio-lab/document' : 'container checks only',
    },
  };
}
