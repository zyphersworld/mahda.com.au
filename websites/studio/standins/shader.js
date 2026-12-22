// STAND-IN for studio-lab/shaders (Saoirse's Material Lab, PR #8). Same record and
// createMaterial interface, but only the Aurora preset draws; the others keep a CSS backdrop.
// Once PR #8 is merged, modules.js uses Saoirse's module instead and this file can be deleted.
//
// Record: { version: 1, preset: studio|tide|aurora|signal, palette: slate|ocean|gold|plum,
//           intensity: 0..1, speed: 0..1, motion: boolean }

const PALETTES = {
  ocean: [[0.025, 0.64, 0.72], [0.29, 0.47, 0.98]],
  gold: [[0.84, 0.46, 0.11], [0.94, 0.74, 0.36]],
  plum: [[0.67, 0.22, 0.63], [0.40, 0.52, 0.96]],
  slate: [[0.29, 0.44, 0.52], [0.38, 0.56, 0.54]],
};
const LABELS = { studio: 'Studio paper', tide: 'Tidal silk', aurora: 'Aurora ribbons', signal: 'Broadcast signal' };

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision mediump float;
uniform vec2 r;uniform float t;uniform float k;uniform vec3 a;uniform vec3 b;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,w=.5;for(int i=0;i<4;i++){v+=w*n(p);p*=2.03;w*=.5;}return v;}
void main(){vec2 u=gl_FragCoord.xy/r;vec2 q=u*vec2(r.x/r.y,1.)*1.6;
float f=fbm(q+vec2(t*.05,-t*.03));float g=fbm(q*1.7-f+vec2(-t*.04,t*.06));
float band=smoothstep(.25,.95,g)*(1.-u.y*.55);
vec3 c=mix(a,b,u.x+f*.4);
gl_FragColor=vec4(c,band*k*.85);}`;

export function listMaterials() {
  return Object.entries(LABELS).map(([preset, label]) => ({ id: preset, preset, label: preset === 'aurora' ? label : `${label} (still)`, palettes: Object.keys(PALETTES) }));
}

export function createMaterial(canvas, { preset = 'aurora', params = {} } = {}) {
  const host = canvas?.parentElement;
  if (!host) return null;
  let rec = { palette: 'plum', intensity: 0.6, speed: 0.5, motion: false, ...params, preset };
  host.dataset.preset = rec.preset;
  host.dataset.palette = rec.palette;
  if (rec.preset !== 'aurora') return { mode: 'static-css', setParams(v) { rec = { ...rec, ...v }; host.dataset.palette = rec.palette; }, start() {}, stop() {}, seek() {}, destroy() {} };
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power', premultipliedAlpha: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
  const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  const u = { r: U('r'), t: U('t'), k: U('k'), a: U('a'), b: U('b') };
  let raf = 0, t = 0, last = 0, running = false;
  const draw = () => {
    const w = Math.min(960, Math.max(1, canvas.clientWidth)), hgt = Math.min(960, Math.max(1, canvas.clientHeight));
    if (canvas.width !== w || canvas.height !== hgt) { canvas.width = w; canvas.height = hgt; gl.viewport(0, 0, w, hgt); }
    const [a, b] = PALETTES[rec.palette] || PALETTES.plum;
    gl.uniform2f(u.r, w, hgt); gl.uniform1f(u.t, t); gl.uniform1f(u.k, Math.min(1, Math.max(0, rec.intensity)));
    gl.uniform3fv(u.a, a); gl.uniform3fv(u.b, b);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
    host.dataset.webgl = 'on';
  };
  const loop = (now) => {
    if (!running) return;
    if (now - last > 41) { t += ((now - (last || now)) / 1000) * (0.2 + rec.speed); last = now; draw(); } // about 24 fps
    raf = requestAnimationFrame(loop);
  };
  const vis = () => { if (document.hidden) cancelAnimationFrame(raf); else if (running) raf = requestAnimationFrame(loop); };
  document.addEventListener('visibilitychange', vis);
  draw();
  return {
    mode: 'still-webgl',
    setParams(v) { rec = { ...rec, ...v }; host.dataset.palette = rec.palette; draw(); },
    start() { if (!running && !matchMedia('(prefers-reduced-motion: reduce)').matches) { running = true; last = 0; raf = requestAnimationFrame(loop); } },
    stop() { running = false; cancelAnimationFrame(raf); },
    seek(s) { t = s; draw(); },
    destroy() { running = false; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
