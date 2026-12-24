import { fragmentSource } from '../glsl.js?v=110a354';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0) * u_scale;
  vec2 pointer = (u_pointer - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.16 + u_speed * 0.48);
  vec2 flow = curl(p * 0.72 + vec2(t * 0.12, -t * 0.09));
  vec2 drifted = p + flow * (0.55 + u_warp * 0.85) + pointer * 0.16;
  float n = fbm(drifted * 1.15 + vec2(t * 0.06, t * 0.03));
  float m = fbm(drifted * 2.05 - flow * (0.4 + u_warp) + vec2(-t * 0.04, t * 0.08));
  float ridge = abs(n - 0.52) * 2.0;
  float plume = smoothstep(0.22, 0.74, n * 0.68 + m * 0.5);
  float vein = smoothstep(0.38, 0.06, ridge) * smoothstep(0.32, 0.78, m);
  float bloom = exp(-2.8 * length(drifted - pointer * 0.35 - vec2(0.22, -0.06)));
  vec3 color = mix(u_color0, u_color1, plume);
  color = mix(color, mix(u_color1, u_color2, 0.35), vein * (0.55 + u_glow * 0.35));
  color += u_color2 * (vein * 0.42 + bloom * 0.28) * u_glow;
  color += grain(uv, u_grain * 0.85);
  float vignette = clamp(1.05 - length(p) * 0.22, 0.58, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'velvet-ink-flow',
  name: 'Velvet ink flow',
  group: 'Fluid and ink',
  tags: ['ink', 'fluid', 'painterly', 'pointer'],
  stillTime: 7.4,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.2, step: 0.05, default: 0.42 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.2, step: 0.05, default: 1.15 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.15, max: 1.35, step: 0.05, default: 0.74 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.58 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.28, step: 0.01, default: 0.07 },
    { key: 'ink', label: 'Ink', type: 'color', default: '#120814' },
    { key: 'plume', label: 'Plume', type: 'color', default: '#6b2d6a' },
    { key: 'bloom', label: 'Bloom', type: 'color', default: '#e2b15a' },
  ],
  variations: [
    { id: 'midnight-velvet', name: 'Midnight velvet', values: { ink: '#0b0714', plume: '#5a2d86', bloom: '#d7a0ff', warp: 0.82, glow: 0.64 } },
    { id: 'harbour-wash', name: 'Harbour wash', values: { ink: '#07141a', plume: '#1f6d78', bloom: '#e0c27a', scale: 1.05, grain: 0.05 } },
    { id: 'sepia-press', name: 'Sepia press', values: { ink: '#1a100c', plume: '#7a4630', bloom: '#e6c49a', warp: 0.58, glow: 0.4 } },
  ],
  fallback: 'radial-gradient(ellipse at 78% 18%, #e2b15a, transparent 42%), radial-gradient(ellipse at 22% 78%, #6b2d6a, transparent 52%), linear-gradient(160deg, #120814, #6b2d6a)',
  colors: ['ink', 'plume', 'bloom'],
  fragment,
});
