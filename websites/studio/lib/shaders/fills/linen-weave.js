import { fragmentSource } from '../glsl.js?v=b117825';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 pointer = u_pointer - 0.5;
  float t = u_time * (0.04 + u_speed * 0.12);
  float freq = 46.0 * u_scale;
  vec2 q = p * freq;
  q += 0.35 * vec2(fbm(p * 4.4 + t * 0.04), fbm(p * 4.1 + 6.2 - t * 0.03)) * u_warp;
  vec2 cell = floor(q);
  vec2 local = fract(q);
  float over = mod(cell.x + cell.y, 2.0);
  float warpW = abs(local.x - 0.5);
  float weftW = abs(local.y - 0.5);
  float warpThread = 1.0 - smoothstep(0.16, 0.42, warpW);
  float weftThread = 1.0 - smoothstep(0.16, 0.42, weftW);
  float top = mix(weftThread, warpThread, over);
  float under = mix(warpThread, weftThread, over);
  float fibre = 0.55 + 0.45 * sin((over > 0.5 ? q.y : q.x) * 18.0 + hash21(cell) * 4.0);
  vec2 rakeDir = normalize(vec2(0.62 + pointer.x * 0.8, -0.28 + pointer.y * 0.7));
  float rake = 0.38 + 0.62 * clamp(dot(normalize(vec2((local.x - 0.5) * (over - 0.5) + 0.001, (local.y - 0.5) * (0.5 - over) + 0.001)), rakeDir), 0.0, 1.0);
  vec3 cloth = mix(u_color0, u_color1, 0.28 + 0.5 * top);
  cloth = mix(cloth, u_color0 * 1.15, under * (1.0 - top) * 0.35);
  cloth *= 0.7 + 0.3 * fibre;
  cloth += u_color2 * rake * top * (0.1 + u_glow * 0.32);
  float slub = step(0.93, hash21(cell + 2.8)) * top;
  cloth = mix(cloth, u_color1 * 0.9 + u_color2 * 0.12, slub * 0.28);
  cloth += grain(uv, u_grain * 0.85);
  float vignette = clamp(1.05 - length(p) * 0.2, 0.62, 1.0);
  gl_FragColor = vec4(cap(cloth * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'linen-weave',
  name: 'Linen weave',
  group: 'Woven and paper',
  tags: ['linen', 'weave', 'textile', 'pointer'],
  stillTime: 4.4,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 0.8, step: 0.05, default: 0.18 },
    { key: 'scale', label: 'Thread scale', type: 'range', min: 0.7, max: 1.8, step: 0.05, default: 1.1 },
    { key: 'warp', label: 'Irregularity', type: 'range', min: 0.1, max: 1.2, step: 0.05, default: 0.58 },
    { key: 'glow', label: 'Raking light', type: 'range', min: 0, max: 1, step: 0.05, default: 0.56 },
    { key: 'grain', label: 'Fibre', type: 'range', min: 0, max: 0.22, step: 0.01, default: 0.07 },
    { key: 'cloth', label: 'Cloth', type: 'color', default: '#3a3228' },
    { key: 'thread', label: 'Thread', type: 'color', default: '#8a7358' },
    { key: 'light', label: 'Light', type: 'color', default: '#e8d8b8' },
  ],
  variations: [
    { id: 'raw-flax', name: 'Raw flax', values: { cloth: '#342c24', thread: '#9a8060', light: '#f0e0c0', glow: 0.62 } },
    { id: 'indigo-linen', name: 'Indigo linen', values: { cloth: '#1c2430', thread: '#4a6078', light: '#c8d4e0', warp: 0.48 } },
    { id: 'evening-napkin', name: 'Evening napkin', values: { cloth: '#2a2420', thread: '#6a5848', light: '#d8c8a8', grain: 0.05, scale: 1.25 } },
  ],
  fallback: 'repeating-linear-gradient(90deg, #3a3228 0 7px, #8a7358 7px 9px), repeating-linear-gradient(0deg, transparent 0 7px, #e8d8b8 7px 8px), linear-gradient(150deg, #3a3228, #8a7358)',
  colors: ['cloth', 'thread', 'light'],
  fragment,
});
