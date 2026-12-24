import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0) * u_scale;
  vec2 pointer = (u_pointer - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.07 + u_speed * 0.22);
  vec2 q = p + pointer * 0.08;
  float warpN = fbm(q * 0.85 + vec2(t * 0.05, -t * 0.03));
  vec2 drifted = q + (warpN - 0.5) * (0.28 + u_warp * 0.55);
  float veinA = abs(fbm(drifted * 1.35 + vec2(2.1, t * 0.04)) - 0.5);
  float veinB = abs(fbm(drifted * 2.15 - vec2(t * 0.03, 1.4)) - 0.48);
  float crack = smoothstep(0.12, 0.02, veinA) + 0.55 * smoothstep(0.09, 0.015, veinB);
  float body = fbm(drifted * 0.7 + vec2(t * 0.02, 0.0));
  float refract = fbm(drifted * 1.8 + vec2(0.18, -0.12) * (0.4 + u_warp));
  vec3 stone = mix(u_color0, u_color1, 0.28 + 0.42 * body);
  stone = mix(stone, mix(u_color1, u_color2, 0.35), refract * 0.28);
  float heat = exp(-2.4 * length(drifted - pointer * 0.4 - vec2(0.18, 0.06)));
  stone += u_color2 * crack * (0.28 + u_glow * 0.42);
  stone += u_color2 * heat * 0.16 * u_glow;
  stone += u_color1 * (1.0 - crack) * 0.05;
  float frost = smoothstep(0.62, 0.9, fbm(drifted * 3.1));
  stone = mix(stone, u_color2 * 0.55 + u_color1 * 0.25, frost * 0.12);
  stone += grain(uv, u_grain);
  float vignette = clamp(1.07 - length(p) * 0.23, 0.56, 1.0);
  gl_FragColor = vec4(cap(stone * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'stained-quartz',
  name: 'Stained quartz',
  group: 'Crystals and voronoi',
  tags: ['quartz', 'mineral', 'veins', 'warm'],
  stillTime: 7.6,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.24 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.65, max: 2.2, step: 0.05, default: 1.1 },
    { key: 'warp', label: 'Refraction', type: 'range', min: 0.1, max: 1.35, step: 0.05, default: 0.7 },
    { key: 'glow', label: 'Inner fire', type: 'range', min: 0, max: 1, step: 0.05, default: 0.58 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.24, step: 0.01, default: 0.06 },
    { key: 'stone', label: 'Stone', type: 'color', default: '#2a2218' },
    { key: 'vein', label: 'Vein', type: 'color', default: '#c9a06a' },
    { key: 'fire', label: 'Fire', type: 'color', default: '#f0c878' },
  ],
  variations: [
    { id: 'honey-quartz', name: 'Honey quartz', values: { stone: '#2a1c10', vein: '#d4a45a', fire: '#f6d48a', glow: 0.66 } },
    { id: 'smoky-vein', name: 'Smoky vein', values: { stone: '#1a1614', vein: '#8a7460', fire: '#d8c4a0', warp: 0.82 } },
    { id: 'rose-mineral', name: 'Rose mineral', values: { stone: '#241418', vein: '#c48a78', fire: '#f0c0a8', grain: 0.05 } },
  ],
  fallback: 'radial-gradient(ellipse at 68% 28%, #f0c878, transparent 34%), radial-gradient(ellipse at 26% 74%, #c9a06a, transparent 50%), linear-gradient(160deg, #2a2218, #4a3824)',
  colors: ['stone', 'vein', 'fire'],
  fragment,
});
