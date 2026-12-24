import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.16 + u_speed * 0.46);
  vec3 color = mix(u_color0, u_color0 + vec3(0.04, 0.015, 0.01), uv.y);
  float tongues = 0.0;
  float core = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float x = (fi - 2.0) * 0.09;
    float sway = (fbm(vec2(uv.y * 2.4 * u_scale - t * 0.55, fi * 1.7)) - 0.5) * (0.08 + u_warp * 0.12);
    sway += 0.03 * sin(t * 1.1 + fi + uv.y * 7.0);
    float height = 0.42 + 0.16 * hash21(vec2(fi, 3.1)) + 0.08 * sin(t * 0.7 + fi);
    float y = clamp(uv.y / height, 0.0, 1.0);
    float width = mix(0.11, 0.018, pow(y, 0.85)) * (0.85 + 0.2 * sin(fi + t));
    float d = abs(uv.x - 0.5 - x - sway * y);
    float body = (1.0 - smoothstep(width * 0.25, width, d)) * (1.0 - smoothstep(0.0, 1.0, y));
    body *= smoothstep(0.0, 0.06, uv.y);
    tongues += body * (0.55 + 0.2 * fi);
    core += (1.0 - smoothstep(0.0, width * 0.45, d)) * (1.0 - y) * 0.55;
  }
  tongues = clamp(tongues, 0.0, 1.35);
  core = clamp(core, 0.0, 1.0);
  vec3 flame = mix(u_color1, u_color2, clamp(core * 0.85 + tongues * 0.25, 0.0, 1.0));
  color = mix(color, flame, clamp(tongues, 0.0, 1.0));
  color += u_color2 * core * (0.28 + u_glow * 0.4);
  float coals = exp(-length((uv - vec2(0.5, 0.08)) * vec2(1.8, 4.0)) * 3.2);
  color += u_color1 * coals * 0.34;
  color += u_color2 * coals * 0.12 * u_glow;
  color += grain(uv, u_grain);
  float vignette = clamp(1.08 - length(p) * 0.26, 0.55, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'campfire-ribbon',
  name: 'Campfire ribbon',
  group: 'Fire and plasma',
  tags: ['fire', 'flame', 'painterly', 'warm'],
  stillTime: 6.4,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.42 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 1.8, step: 0.05, default: 1.05 },
    { key: 'warp', label: 'Turbulence', type: 'range', min: 0.1, max: 1.3, step: 0.05, default: 0.7 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.64 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.24, step: 0.01, default: 0.05 },
    { key: 'night', label: 'Night', type: 'color', default: '#120c0a' },
    { key: 'flame', label: 'Flame', type: 'color', default: '#e06028' },
    { key: 'ember', label: 'Ember', type: 'color', default: '#ffd089' },
  ],
  variations: [
    { id: 'beach-fire', name: 'Beach fire', values: { night: '#100c0c', flame: '#e86830', ember: '#ffd8a0' } },
    { id: 'low-coals', name: 'Low coals', values: { night: '#140e0a', flame: '#c44820', ember: '#f0b868', glow: 0.5 } },
    { id: 'tall-flame', name: 'Tall flame', values: { night: '#0e0a0a', flame: '#ef7030', ember: '#ffe2b0', warp: 0.82, glow: 0.74 } },
  ],
  fallback: 'radial-gradient(ellipse at 50% 78%, #ffd089, transparent 24%), radial-gradient(ellipse at 50% 58%, #e06028, transparent 40%), linear-gradient(180deg, #120c0a, #2a140c)',
  colors: ['night', 'flame', 'ember'],
  fragment,
});
