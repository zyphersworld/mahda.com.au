import { fragmentSource } from '../glsl.js?v=9c3b0e2';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.14 + u_speed * 0.4);
  float heat = 1.0 - smoothstep(0.08, 0.95, uv.y);
  float shimmer = sin(uv.x * 22.0 + t * 1.6 + fbm(vec2(uv.x * 3.0, t * 0.2)) * 3.0) * u_shimmer * 0.012;
  vec2 q = uv + vec2(shimmer, 0.0);
  float n = fbm(vec2(q.x * 2.4 * u_scale, q.y * 2.0 - t * 0.15));
  vec3 color = mix(u_color0, u_color1, heat * (0.55 + n * 0.35));
  color += u_color1 * heat * heat * (0.18 + u_glow * 0.28);
  float mouth = exp(-length((uv - vec2(0.5, 0.12)) * vec2(1.4, 2.4)) * 3.2);
  color += u_color2 * mouth * (0.28 + u_glow * 0.35);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float seed = hash21(vec2(fi, 2.7));
    float x = fract(seed + 0.13 * fi);
    float rise = fract(seed * 1.7 + t * (0.12 + seed * 0.18));
    vec2 spark = vec2(x + 0.04 * sin(t + fi), 0.08 + rise * 0.86);
    vec2 d = (uv - spark) * vec2(u_resolution.x / u_resolution.y, 1.0);
    float core = exp(-dot(d, d) * 1400.0);
    float glow = exp(-length(d) * 46.0) * 0.22;
    float trail = exp(-abs(d.x) * 70.0) * exp(-max(d.y, 0.0) * 18.0) * 0.18;
    color += u_color2 * (core * 1.05 + glow * u_glow + trail) * (0.4 + 0.6 * (1.0 - rise));
  }
  color += grain(uv, u_grain);
  float vignette = clamp(1.08 - length(p) * 0.26, 0.55, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'forge-embers',
  name: 'Forge embers',
  group: 'Fire and plasma',
  tags: ['fire', 'embers', 'forge', 'sparks'],
  stillTime: 5.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.4 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 1.9, step: 0.05, default: 1.0 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.7 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.48 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.24, step: 0.01, default: 0.06 },
    { key: 'iron', label: 'Iron', type: 'color', default: '#140c0a' },
    { key: 'heat', label: 'Heat', type: 'color', default: '#c44a18' },
    { key: 'spark', label: 'Spark', type: 'color', default: '#ffd089' },
  ],
  variations: [
    { id: 'open-hearth', name: 'Open hearth', values: { iron: '#100908', heat: '#d4541c', spark: '#ffd89a', glow: 0.76 } },
    { id: 'coal-bed', name: 'Coal bed', values: { iron: '#0c0808', heat: '#a33814', spark: '#f0b060', shimmer: 0.36 } },
    { id: 'white-heat', name: 'White heat', values: { iron: '#16100c', heat: '#e06828', spark: '#fff1c8', glow: 0.84 } },
  ],
  fallback: 'radial-gradient(ellipse at 50% 88%, #ffd089, transparent 28%), radial-gradient(ellipse at 50% 70%, #c44a18, transparent 46%), linear-gradient(180deg, #140c0a, #3a140c)',
  colors: ['iron', 'heat', 'spark'],
  fragment,
});
