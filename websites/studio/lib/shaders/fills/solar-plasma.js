import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0) * u_scale;
  float t = u_time * (0.12 + u_speed * 0.38);
  vec2 flow = curl(p * 0.85 + vec2(t * 0.1, -t * 0.08));
  vec2 q = p + flow * (0.45 + u_warp * 0.7);
  q = rot2(t * 0.08) * q;
  float n = fbm(q * 1.2 + t * 0.05);
  float m = fbm(q * 2.1 - flow * 0.6 - t * 0.04);
  float filament = abs(n - 0.5) * 2.0;
  float veins = (1.0 - smoothstep(0.05, 0.28, filament)) * smoothstep(0.28, 0.78, m);
  float bloom = exp(-2.2 * length(q));
  float ramp = clamp(n * 0.4 + m * 0.28 + veins * 0.55, 0.0, 1.0);
  vec3 color = mix(u_color0, u_color1, ramp);
  color = mix(color, u_color2, veins * (0.5 + u_glow * 0.4));
  color += u_color2 * (veins * 0.48 + bloom * 0.18) * u_glow;
  float pulse = 0.5 + 0.5 * sin(t * 0.7 + n * 4.0);
  color += u_color1 * pulse * u_shimmer * 0.08;
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.24, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'solar-plasma',
  name: 'Solar plasma',
  group: 'Fire and plasma',
  tags: ['plasma', 'solar', 'filaments', 'glow'],
  stillTime: 7.2,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.38 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 2.0, step: 0.05, default: 1.1 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.15, max: 1.35, step: 0.05, default: 0.76 },
    { key: 'glow', label: 'Bloom', type: 'range', min: 0, max: 1, step: 0.05, default: 0.66 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
    { key: 'void', label: 'Void', type: 'color', default: '#140814' },
    { key: 'filament', label: 'Filament', type: 'color', default: '#e24a6a' },
    { key: 'bloom', label: 'Bloom', type: 'color', default: '#ffd0a0' },
  ],
  variations: [
    { id: 'magenta-loop', name: 'Magenta loop', values: { void: '#120614', filament: '#ef5a88', glow: 0.72 } },
    { id: 'copper-flare', name: 'Copper flare', values: { void: '#160c08', filament: '#e07838', shimmer: 0.48 } },
    { id: 'violet-wind', name: 'Violet wind', values: { void: '#0c0818', filament: '#8a62e0', warp: 0.88 } },
  ],
  fallback: 'radial-gradient(ellipse at 50% 48%, #ffd0a0, transparent 28%), radial-gradient(ellipse at 42% 56%, #e24a6a, transparent 48%), linear-gradient(160deg, #140814, #3a1830)',
  colors: ['void', 'filament', 'bloom'],
  fragment,
});
