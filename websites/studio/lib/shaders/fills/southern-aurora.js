import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.12 + u_speed * 0.4);
  float scroll = (u_scroll - 0.5) * 0.28;
  vec3 sky = mix(u_color0 * 0.55, u_color0 + vec3(0.03, 0.05, 0.09), uv.y);
  vec2 starUv = uv * u_resolution / 2.4;
  vec2 starCell = floor(starUv);
  vec2 starLocal = fract(starUv) - 0.5;
  float stars = step(0.992, hash21(starCell)) * exp(-dot(starLocal, starLocal) * 22.0) * (0.35 + 0.4 * hash21(starCell + 3.1));
  vec3 color = sky + vec3(stars) * (0.45 + 0.55 * uv.y);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float y = uv.y + scroll * (0.22 + fi * 0.08);
    float wave = 0.08 * sin(p.x * (2.0 + fi * 0.55) * u_scale + t + fi);
    wave += 0.035 * sin(p.x * 5.4 - t * 0.65 + fi * 1.6);
    float n = fbm(vec2(p.x * u_scale * 1.1 + t * 0.07, y * 2.1 + fi));
    float ribbon = y - 0.28 - fi * 0.09 + wave + (n - 0.5) * u_warp * 0.18;
    float curtain = exp(-abs(ribbon) / (0.028 + fi * 0.008));
    float veil = exp(-abs(ribbon) / (0.11 + fi * 0.02));
    vec3 tint = mix(u_color1, u_color2, fi / 3.0);
    color += tint * (curtain * (0.38 + u_glow * 0.42) + veil * 0.16);
  }
  color += grain(uv, u_grain);
  float vignette = clamp(1.08 - length(p) * 0.24, 0.55, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'southern-aurora',
  name: 'Southern aurora',
  group: 'Aurora and light',
  tags: ['aurora', 'light', 'night', 'scroll'],
  stillTime: 9.2,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.36 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.0, step: 0.05, default: 1.0 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.4, step: 0.05, default: 0.7 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.62 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.24, step: 0.01, default: 0.05 },
    { key: 'sky', label: 'Sky', type: 'color', default: '#071018' },
    { key: 'ribbon', label: 'Ribbon', type: 'color', default: '#3dcea0' },
    { key: 'crown', label: 'Crown', type: 'color', default: '#d46ad8' },
  ],
  variations: [
    { id: 'polar-dawn', name: 'Polar dawn', values: { sky: '#0b1420', ribbon: '#7ee0c8', crown: '#f0c27a', glow: 0.7 } },
    { id: 'violet-curtain', name: 'Violet curtain', values: { sky: '#090614', ribbon: '#7a6cff', crown: '#ef7ad2', warp: 0.88 } },
    { id: 'southern-night', name: 'Southern night', values: { sky: '#050b12', ribbon: '#2fbf8a', crown: '#8ad4ff', grain: 0.04, speed: 0.28 } },
  ],
  fallback: 'radial-gradient(ellipse at 70% 18%, #d46ad8, transparent 40%), radial-gradient(ellipse at 40% 62%, #3dcea0, transparent 55%), linear-gradient(180deg, #071018, #0d2430)',
  colors: ['sky', 'ribbon', 'crown'],
  fragment,
});
