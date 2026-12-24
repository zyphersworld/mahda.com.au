import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 aspect = vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 p = (uv - 0.5) * aspect * u_scale;
  vec2 pointer = (u_pointer - 0.5) * aspect;
  float t = u_time * (0.07 + u_speed * 0.26);
  vec2 delta = p - pointer * 0.92;
  float dist = length(delta);
  float ripple = sin(dist * 16.0 - t * 2.4) * exp(-dist * 3.1) * (0.018 + u_warp * 0.028);
  vec2 q = p + (delta / max(dist, 0.001)) * ripple;
  float fiber = noise(q * vec2(22.0, 8.0) + vec2(t * 0.03, 0.0));
  float tooth = noise(q * vec2(9.0, 28.0));
  float paper = fbm(q * 1.35 + vec2(t * 0.015, -t * 0.01));
  vec2 drift = q + vec2(sin(t * 0.21), cos(t * 0.17)) * 0.08;
  float washA = fbm(drift * 0.92 + vec2(0.4, -0.2));
  float washB = fbm(drift * 1.7 - vec2(t * 0.04, t * 0.03) + paper * u_warp * 0.55);
  float bloom = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 centre = vec2(-0.34 + fi * 0.22, 0.16 - fi * 0.12);
    centre += vec2(sin(t * 0.18 + fi * 1.7), cos(t * 0.14 + fi)) * 0.08;
    float radius = 0.16 + fi * 0.04 + washB * 0.1;
    bloom += exp(-dot(q - centre, q - centre) / (radius * radius)) * (0.38 + washA * 0.28);
  }
  float ink = smoothstep(0.16, 0.82, bloom * 0.58 + washA * 0.34 + washB * 0.26);
  float edge = smoothstep(0.26, 0.5, ink) * smoothstep(0.9, 0.56, ink);
  vec3 paperTone = mix(u_color0, u_color2, 0.22 + fiber * 0.18 + tooth * 0.08);
  vec3 color = mix(paperTone, u_color1, ink * (0.78 + paper * 0.22));
  color = mix(color, u_color2, edge * 0.28 + (1.0 - ink) * fiber * 0.12);
  color += u_color2 * edge * u_glow * 0.32;
  color += grain(uv, u_grain * (0.75 + fiber * 0.45));
  float vignette = clamp(1.06 - length(p) * 0.22, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'sumi-wash',
  name: 'Sumi wash',
  group: 'Fluid and ink',
  tags: ['ink', 'sumi', 'wash', 'pointer'],
  stillTime: 8.1,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.32 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.0, step: 0.05, default: 1.05 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.3, step: 0.05, default: 0.62 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.48 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.24, step: 0.01, default: 0.08 },
    { key: 'paper', label: 'Paper', type: 'color', default: '#2a2620' },
    { key: 'ink', label: 'Ink', type: 'color', default: '#0c0b0a' },
    { key: 'wash', label: 'Wash', type: 'color', default: '#9a8b72' },
  ],
  variations: [
    { id: 'night-washi', name: 'Night washi', values: { paper: '#1c1a18', ink: '#070706', wash: '#8a7c66', grain: 0.07 } },
    { id: 'tea-bloom', name: 'Tea bloom', values: { paper: '#2c241c', ink: '#14100c', wash: '#b08962', warp: 0.74, glow: 0.56 } },
    { id: 'river-stone', name: 'River stone', values: { paper: '#22262a', ink: '#0a0c0e', wash: '#8a9694', speed: 0.26, scale: 1.18 } },
  ],
  fallback: 'radial-gradient(ellipse at 72% 28%, #9a8b72, transparent 44%), radial-gradient(ellipse at 30% 70%, #0c0b0a, transparent 52%), linear-gradient(160deg, #2a2620, #0c0b0a)',
  colors: ['paper', 'ink', 'wash'],
  fragment,
});
