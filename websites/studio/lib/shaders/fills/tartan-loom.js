import { fragmentSource } from '../glsl.js?v=9c3b0e2';

const fragment = fragmentSource(`
float band(float x, float period, float width){
  float m = abs(fract(x / period) - 0.5);
  return smoothstep(width, width - 0.04, m);
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 pointer = u_pointer - 0.5;
  float t = u_time * (0.05 + u_speed * 0.14);
  float s = 3.4 * u_scale;
  vec2 q = p * s;
  q += 0.04 * vec2(sin(q.y * 2.2 + t), cos(q.x * 1.8 - t * 0.7)) * u_warp;
  float settX = band(q.x, 1.0, 0.18) + 0.55 * band(q.x + 0.28, 1.0, 0.07) + 0.35 * band(q.x, 0.5, 0.04);
  float settY = band(q.y, 1.0, 0.18) + 0.55 * band(q.y + 0.28, 1.0, 0.07) + 0.35 * band(q.y, 0.5, 0.04);
  float weave = step(0.5, fract((floor(q.x * 14.0) + floor(q.y * 14.0)) * 0.5));
  float thread = mix(
    1.0 - smoothstep(0.22, 0.48, abs(fract(q.y * 14.0) - 0.5)),
    1.0 - smoothstep(0.22, 0.48, abs(fract(q.x * 14.0) - 0.5)),
    weave
  );
  vec3 cloth = u_color0;
  cloth = mix(cloth, u_color1, clamp(settX, 0.0, 1.0) * 0.78);
  cloth = mix(cloth, mix(u_color1, u_color2, 0.45), clamp(settY, 0.0, 1.0) * 0.62);
  cloth = mix(cloth, u_color2, clamp(settX * settY, 0.0, 1.0) * 0.55);
  cloth *= 0.78 + 0.22 * thread;
  float sheen = pow(0.5 + 0.5 * sin((q.x + q.y) * 9.0 + pointer.x * 2.0), 3.0);
  cloth += u_color2 * sheen * thread * u_shimmer * 0.16;
  cloth += u_color2 * (0.04 + 0.06 * pointer.y) * thread;
  cloth += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.22, 0.58, 1.0);
  gl_FragColor = vec4(cap(cloth * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'tartan-loom',
  name: 'Tartan loom',
  group: 'Woven and paper',
  tags: ['tartan', 'weave', 'textile', 'bands'],
  stillTime: 5.1,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 0.8, step: 0.05, default: 0.16 },
    { key: 'scale', label: 'Sett scale', type: 'range', min: 0.7, max: 2.1, step: 0.05, default: 1.05 },
    { key: 'warp', label: 'Ease', type: 'range', min: 0.05, max: 1.1, step: 0.05, default: 0.42 },
    { key: 'shimmer', label: 'Sheen', type: 'range', min: 0, max: 1, step: 0.05, default: 0.48 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.2, step: 0.01, default: 0.05 },
    { key: 'ground', label: 'Ground', type: 'color', default: '#1a2a1c' },
    { key: 'band', label: 'Band', type: 'color', default: '#8a2030' },
    { key: 'accent', label: 'Accent', type: 'color', default: '#d4b45a' },
  ],
  variations: [
    { id: 'forest-dress', name: 'Forest dress', values: { ground: '#142418', band: '#8a2030', accent: '#d4b45a', shimmer: 0.52 } },
    { id: 'harbour-watch', name: 'Harbour watch', values: { ground: '#14202a', band: '#2a4a6a', accent: '#c8b070', warp: 0.36 } },
    { id: 'ember-plaid', name: 'Ember plaid', values: { ground: '#241410', band: '#8a3020', accent: '#e0a050', scale: 1.2, grain: 0.04 } },
  ],
  fallback: 'repeating-linear-gradient(90deg, #1a2a1c 0 18px, #8a2030 18px 28px, #1a2a1c 28px 40px, #d4b45a 40px 44px), repeating-linear-gradient(0deg, transparent 0 18px, #8a2030 18px 28px), linear-gradient(145deg, #1a2a1c, #2a2018)',
  colors: ['ground', 'band', 'accent'],
  fragment,
});
