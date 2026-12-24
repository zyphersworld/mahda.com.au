import { fragmentSource } from '../glsl.js?v=9c3b0e2';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.16 + u_speed * 0.5);
  vec2 pointer = u_pointer - 0.5;
  float shimmer = sin(uv.x * 18.0 + t * 1.3 + fbm(vec2(uv.x * 3.0, t * 0.15)) * 2.0) * u_shimmer * 0.008;
  vec2 q = uv + vec2(0.0, shimmer);
  vec3 night = mix(u_color0 * 0.7, u_color0 + vec3(0.03, 0.025, 0.02), q.y);
  float persp = mix(0.55, 1.35, 1.0 - q.y);
  float lane = (q.y - 0.27) * persp - 0.02 * sin(q.x * 4.4);
  float track = smoothstep(0.13, 0.015, abs(lane));
  float rim = smoothstep(0.16, 0.11, abs(lane)) * smoothstep(0.08, 0.13, abs(lane));
  float clay = smoothstep(0.46, 0.12, q.y) * (0.28 + 0.22 * fbm(vec2(q.x * 5.0 * persp, q.y * 4.0)));
  vec3 color = mix(night, u_color1, track * 0.82 + clay * 0.4);
  color += u_color1 * rim * 0.18;
  float haze = fbm(vec2(q.x * 2.2 + t * 0.04, q.y * 1.5 - t * 0.025));
  color = mix(color, u_color1 * 0.55 + u_color2 * 0.12, haze * u_haze * 0.28);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 lamp = vec2(0.16 + fi * 0.23 + pointer.x * 0.03, 0.80 + 0.015 * sin(t * 0.35 + fi));
    vec2 d = (q - lamp) * vec2(u_resolution.x / u_resolution.y, 1.0);
    float dist = length(d);
    float core = exp(-dist * dist * 160.0);
    float bloom = exp(-dist * 10.5) * u_glow;
    float shaft = exp(-abs(d.x) * 28.0) * smoothstep(0.04, 0.48, lamp.y - q.y) * 0.07 * u_glow;
    color += u_color2 * (core * 0.95 + bloom * 0.34 + shaft);
    float flare = exp(-abs(q.y - lamp.y) * 70.0) * exp(-abs(q.x - lamp.x) * 3.4) * 0.08 * u_glow;
    color += u_color2 * flare;
  }
  color += grain(uv, u_grain);
  float vignette = clamp(1.08 - length(p) * 0.28, 0.55, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'speedway-track-lights',
  name: 'Speedway track lights',
  group: 'Speedway',
  tags: ['speedway', 'lights', 'night', 'haze'],
  stillTime: 5.6,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.34 },
    { key: 'haze', label: 'Haze', type: 'range', min: 0, max: 1, step: 0.05, default: 0.48 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.7 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.42 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.26, step: 0.01, default: 0.06 },
    { key: 'night', label: 'Night', type: 'color', default: '#0b0d12' },
    { key: 'clay', label: 'Clay', type: 'color', default: '#8a4a28' },
    { key: 'lamp', label: 'Lamp', type: 'color', default: '#ffd089' },
  ],
  variations: [
    { id: 'night-meeting', name: 'Night meeting', values: { night: '#07090e', clay: '#7a3d22', lamp: '#ffd089', glow: 0.76 } },
    { id: 'dusk-clay', name: 'Dusk clay', values: { night: '#1a1210', clay: '#b86a3a', lamp: '#ffe0b0', haze: 0.58, shimmer: 0.3 } },
    { id: 'floodlit-final', name: 'Floodlit final', values: { night: '#05070c', clay: '#6a3820', lamp: '#fff1c9', glow: 0.88, grain: 0.04 } },
  ],
  fallback: 'radial-gradient(circle at 18% 18%, #ffd089, transparent 16%), radial-gradient(circle at 50% 16%, #ffd089, transparent 16%), radial-gradient(circle at 82% 18%, #ffd089, transparent 16%), linear-gradient(180deg, #0b0d12 0%, #0b0d12 58%, #8a4a28 100%)',
  colors: ['night', 'clay', 'lamp'],
  fragment,
});
