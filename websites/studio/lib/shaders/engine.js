// Shared WebGL fill runtime. No DOM, window or GPU access at module load.
import { cleanValues, defaultsOf, fallbackFromFill, hexToRgb, selectOptions } from './format.js?v=9c3b0e2';
import { VERTEX } from './glsl.js?v=9c3b0e2';

function bufferSize(cssWidth, cssHeight, devicePixelRatio = 1) {
  const w = Math.max(1, Math.min(100000, Number.isFinite(cssWidth) ? cssWidth : 1));
  const h = Math.max(1, Math.min(100000, Number.isFinite(cssHeight) ? cssHeight : 1));
  const scale = Math.min(1.5, Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1),
    960 / w, 960 / h, Math.sqrt(260000 / (w * h)));
  return [Math.max(1, Math.floor(w * scale)), Math.max(1, Math.floor(h * scale))];
}

const instances = new Set();
let shared = null;
let frame = 0;
let quality = 1;
let frameAvg = 16;
let lastTick = 0;

const UNIFORMS = ['resolution', 'time', 'pointer', 'scroll', 'quality', 'speed', 'scale', 'warp', 'glow', 'grain', 'detail', 'haze', 'shimmer', 'color0', 'color1', 'color2', 'color3'];
const BOUND_KEYS = new Set(['speed', 'scale', 'warp', 'glow', 'grain', 'haze', 'shimmer']);

function extraUniformValue(param, values) {
  if (param.type === 'range') return values[param.key];
  if (param.type === 'toggle') return values[param.key] ? 1 : 0;
  if (param.type === 'select') {
    const index = selectOptions(param).findIndex(([value]) => value === values[param.key]);
    return index < 0 ? 0 : index;
  }
  return 0;
}

function reducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Shader allocation failed');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    throw new Error('Shader compile failed');
  }
  return shader;
}

function createShared() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', {
    alpha: false, antialias: false, depth: false, stencil: false,
    preserveDrawingBuffer: true, powerPreference: 'low-power',
  });
  if (!gl) return null;
  const buffer = gl.createBuffer();
  if (!buffer) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const programs = new Map();
  const lost = (event) => {
    event.preventDefault();
    for (const instance of instances) instance.onLost();
  };
  const restored = () => {
    shared = null;
    for (const instance of instances) instance.onRestored();
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  return { canvas, gl, buffer, programs, lost, restored };
}

function acquire() {
  if (shared?.gl && !shared.gl.isContextLost()) return shared;
  shared = createShared();
  return shared;
}

function programFor(fill) {
  const gpu = acquire();
  if (!gpu) return null;
  if (gpu.programs.has(fill.id)) return gpu.programs.get(fill.id);
  const { gl } = gpu;
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fill.fragment);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    throw new Error('Program link failed');
  }
  const attrib = gl.getAttribLocation(program, 'a_position');
  const uniforms = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, `u_${name}`)]));
  const compiled = { program, attrib, uniforms };
  gpu.programs.set(fill.id, compiled);
  return compiled;
}

function releaseSharedIfIdle() {
  if (instances.size || !shared) return;
  const { gl, canvas, programs, buffer, lost, restored } = shared;
  canvas.removeEventListener('webglcontextlost', lost);
  canvas.removeEventListener('webglcontextrestored', restored);
  for (const compiled of programs.values()) gl.deleteProgram(compiled.program);
  if (buffer) gl.deleteBuffer(buffer);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  shared = null;
  quality = 1;
  frameAvg = 16;
}

function drawFill(fill, values, time, pointer, scroll, width, height) {
  const gpu = acquire();
  const compiled = programFor(fill);
  if (!gpu || !compiled) return null;
  const { gl, canvas, buffer } = gpu;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  gl.viewport(0, 0, width, height);
  gl.useProgram(compiled.program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(compiled.attrib);
  gl.vertexAttribPointer(compiled.attrib, 2, gl.FLOAT, false, 0, 0);
  const u = compiled.uniforms;
  const colors = (fill.colors || []).map((key) => hexToRgb(values[key]));
  while (colors.length < 4) colors.push([0, 0, 0]);
  gl.uniform2f(u.resolution, width, height);
  gl.uniform1f(u.time, time);
  gl.uniform2f(u.pointer, pointer[0], pointer[1]);
  gl.uniform1f(u.scroll, scroll);
  gl.uniform1f(u.quality, quality);
  gl.uniform1f(u.speed, values.speed ?? 0.4);
  gl.uniform1f(u.scale, values.scale ?? 1);
  gl.uniform1f(u.warp, values.warp ?? 0.55);
  gl.uniform1f(u.glow, values.glow ?? 0.55);
  gl.uniform1f(u.grain, values.grain ?? 0.05);
  gl.uniform1f(u.detail, Math.max(2, Math.round(2 + quality * 3)));
  gl.uniform1f(u.haze, values.haze ?? 0.4);
  gl.uniform1f(u.shimmer, values.shimmer ?? 0.3);
  gl.uniform3fv(u.color0, colors[0]);
  gl.uniform3fv(u.color1, colors[1]);
  gl.uniform3fv(u.color2, colors[2]);
  gl.uniform3fv(u.color3, colors[3]);
  if (!compiled.extra) compiled.extra = {};
  for (const param of fill.params || []) {
    if (param.type === 'color' || BOUND_KEYS.has(param.key)) continue;
    const name = `u_${param.key}`;
    if (!(name in compiled.extra)) compiled.extra[name] = gl.getUniformLocation(compiled.program, name);
    const loc = compiled.extra[name];
    if (loc) gl.uniform1f(loc, extraUniformValue(param, values));
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas;
}

function schedule() {
  if (frame || typeof requestAnimationFrame !== 'function') return;
  const any = [...instances].some((instance) => instance.wantsFrame());
  if (!any) return;
  frame = requestAnimationFrame(tick);
}

function tick(now) {
  frame = 0;
  const dt = lastTick ? Math.min(100, now - lastTick) : 16;
  lastTick = now;
  frameAvg = frameAvg * 0.9 + dt * 0.1;
  if (frameAvg > 28) quality = Math.max(0.45, quality - 0.04);
  else if (frameAvg < 18) quality = Math.min(1, quality + 0.02);
  for (const instance of instances) instance.step(now, dt);
  schedule();
}

function applyFallback(host, fill, values) {
  if (!host) return;
  host.dataset.fill = fill.id;
  host.dataset.webgl = 'off';
  const colors = (fill.colors || []).map((key) => values[key]).filter(Boolean);
  if (!host.style?.setProperty) return;
  if (colors[0]) host.style.setProperty('--fill-a', colors[0]);
  if (colors[1]) host.style.setProperty('--fill-b', colors[1]);
  if (colors[2]) host.style.setProperty('--fill-c', colors[2]);
  host.style.setProperty('--fill-fallback', fallbackFromFill(fill, values));
}

export function mountFill(canvas, { fill, values = {}, lowPower = false, onState } = {}) {
  const host = canvas?.parentElement;
  if (!host || !fill) return null;
  host.classList?.add('material-surface');
  canvas.setAttribute?.('aria-hidden', 'true');
  const state = {
    values: { ...defaultsOf(fill), ...cleanValues(fill.params, values) },
    motion: values.motion === true,
    lowPower: lowPower === true,
    inView: true,
    time: fill.stillTime || 6,
    pointer: [0.5, 0.5],
    scroll: 0.5,
    last: null,
    lastDraw: null,
    disposed: false,
    mode: 'static-css',
  };
  const report = () => {
    if (typeof onState === 'function') onState({ mode: state.mode, reducedMotion: reducedMotion(), values: { ...state.values } });
  };
  const paintFallback = () => {
    state.mode = 'static-css';
    applyFallback(host, fill, state.values);
    report();
  };
  const canAnimate = () => state.motion && (state.values.speed ?? 0) > 0 && !reducedMotion() && !state.lowPower
    && state.inView && typeof document !== 'undefined' && !document.hidden && state.mode !== 'static-css';

  function blit(source) {
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return false;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return true;
  }

  function render() {
    if (state.disposed || state.lowPower || !state.inView || (typeof document !== 'undefined' && document.hidden)) return false;
    try {
      const size = host.getBoundingClientRect?.() || { width: canvas.clientWidth || 320, height: canvas.clientHeight || 180 };
      if (!(size.width >= 2 && size.height >= 2)) return false;
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
      let [w, h] = bufferSize(size.width, size.height, dpr);
      w = Math.max(1, Math.floor(w * quality));
      h = Math.max(1, Math.floor(h * quality));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const source = drawFill(fill, state.values, reducedMotion() ? (fill.stillTime || 6) : state.time, state.pointer, state.scroll, w, h);
      if (!source || !blit(source)) {
        paintFallback();
        return false;
      }
      host.dataset.fill = fill.id;
      host.dataset.webgl = 'on';
      state.mode = canAnimate() ? 'animated' : 'still-webgl';
      report();
      return true;
    } catch {
      paintFallback();
      return false;
    }
  }

  const api = {
    wantsFrame: () => !state.disposed && canAnimate(),
    step(now, dt) {
      if (!canAnimate()) return;
      if (state.lastDraw !== null && now - state.lastDraw < 1000 / 24) return;
      state.time = (state.time + dt * 0.001) % 240;
      if (render()) state.lastDraw = now;
    },
    onLost() { paintFallback(); },
    onRestored() { if (!state.disposed && !state.lowPower) { render(); schedule(); } },
  };

  function sync() {
    if (state.disposed) return;
    if (state.lowPower || typeof document === 'undefined') { paintFallback(); return; }
    if (reducedMotion()) state.time = fill.stillTime || 6;
    render();
    schedule();
  }

  const onPointer = (event) => {
    const box = host.getBoundingClientRect?.();
    if (!box || !box.width || !box.height) return;
    state.pointer = [
      Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
      Math.min(1, Math.max(0, 1 - (event.clientY - box.top) / box.height)),
    ];
    if (!canAnimate()) render();
  };
  const onScroll = () => {
    const box = host.getBoundingClientRect?.();
    if (!box || typeof window === 'undefined') return;
    const view = window.innerHeight || 1;
    state.scroll = Math.min(1, Math.max(0, 1 - (box.top + box.height / 2) / view));
    if (!canAnimate()) render();
  };
  const onVisibility = () => sync();
  const onReduced = () => sync();
  const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

  if (typeof host.addEventListener === 'function') host.addEventListener('pointermove', onPointer);
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', sync);
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  if (query?.addEventListener) query.addEventListener('change', onReduced);
  else query?.addListener?.(onReduced);
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => sync()) : null;
  resize?.observe(host);
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
    state.inView = entries.some((entry) => entry.isIntersecting);
    sync();
  }) : null;
  observer?.observe(host);

  instances.add(api);
  applyFallback(host, fill, state.values);
  sync();

  return {
    get mode() { return state.mode; },
    setParams(next = {}) {
      if (state.disposed) return;
      if (typeof next.motion === 'boolean') state.motion = next.motion;
      state.values = { ...state.values, ...cleanValues(fill.params, { ...state.values, ...next }) };
      applyFallback(host, fill, state.values);
      sync();
    },
    start() { if (!state.disposed) { state.motion = true; sync(); } },
    stop() { if (!state.disposed) { state.motion = false; sync(); } },
    seek(seconds) {
      if (state.disposed) return;
      state.motion = false;
      state.time = Math.min(240, Math.max(0, Number(seconds) || 0));
      sync();
    },
    setLowPower(value) {
      if (state.disposed) return;
      state.lowPower = value === true;
      sync();
    },
    setPointer(x, y) {
      state.pointer = [Math.min(1, Math.max(0, Number(x) || 0)), Math.min(1, Math.max(0, Number(y) || 0))];
      if (!canAnimate()) render();
    },
    setScroll(value) {
      state.scroll = Math.min(1, Math.max(0, Number(value) || 0));
      if (!canAnimate()) render();
    },
    getValues() { return { ...state.values }; },
    destroy() {
      if (state.disposed) return;
      state.disposed = true;
      instances.delete(api);
      resize?.disconnect();
      observer?.disconnect();
      host.removeEventListener?.('pointermove', onPointer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', sync);
      }
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      if (query?.removeEventListener) query.removeEventListener('change', onReduced);
      else query?.removeListener?.(onReduced);
      host.dataset.webgl = 'off';
      releaseSharedIfIdle();
      if (!instances.size && frame && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
  };
}
