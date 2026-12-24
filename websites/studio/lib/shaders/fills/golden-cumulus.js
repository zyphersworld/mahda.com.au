import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.06 + u_speed * 0.22);
  vec3 zenith = u_color0;
  vec3 horizon = mix(u_color0, u_color2, 0.58);
  vec3 color = mix(horizon, zenith, smoothstep(0.2, 0.98, uv.y));
  vec2 sun = vec2(0.27, 0.36);
  float sunDisk = exp(-length((uv - sun) * vec2(u_resolution.x / u_resolution.y, 1.0)) * 7.2);
  color += u_color2 * sunDisk * (0.4 + u_glow * 0.4);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 q = vec2((uv.x + t * (0.07 + fi * 0.025)) * (1.15 + fi * 0.22) * u_scale, uv.y * (1.7 + fi * 0.18) + fi);
    q += curl(q * 0.7 + fi * 1.1) * (0.14 + u_warp * 0.18);
    float n = fbm(q);
    float billow = fbm(q * 1.85 + vec2(2.2, -fi));
    float density = n * 0.62 + billow * 0.38;
    float band = smoothstep(0.18, 0.34, uv.y) * (1.0 - smoothstep(0.58, 0.86, uv.y));
    float mass = smoothstep(0.5, 0.64, density) * band;
    float lit = clamp(0.25 + (sun.x - uv.x) * 0.8 + (0.52 - uv.y) * 0.45 + (density - 0.5) * 0.4, 0.1, 1.0);
    vec3 body = mix(u_color1 * 0.34, u_color1, lit);
    body = mix(body, u_color2, pow(lit, 1.55) * (0.36 + u_glow * 0.38));
    float rim = smoothstep(0.5, 0.58, density) * (1.0 - smoothstep(0.58, 0.7, density));
    body += u_color2 * rim * u_glow * 0.32;
    color = mix(color, body, mass * (0.88 + u_haze * 0.06));
  }
  color += grain(uv, u_grain);
  float vignette = clamp(1.05 - length(p) * 0.18, 0.6, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'golden-cumulus',
  name: 'Golden cumulus',
  group: 'Clouds and weather',
  tags: ['clouds', 'sunset', 'cumulus', 'gold'],
  stillTime: 9.0,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.28 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 2.0, step: 0.05, default: 1.0 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.3, step: 0.05, default: 0.64 },
    { key: 'glow', label: 'Sun glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.7 },
    { key: 'haze', label: 'Haze', type: 'range', min: 0, max: 1, step: 0.05, default: 0.34 },
    { key: 'dusk', label: 'Dusk', type: 'color', default: '#2a1c38' },
    { key: 'cloud', label: 'Cloud', type: 'color', default: '#f0c9a0' },
    { key: 'sun', label: 'Sun', type: 'color', default: '#ffd7a0' },
  ],
  variations: [
    { id: 'harbour-sunset', name: 'Harbour sunset', values: { dusk: '#241830', cloud: '#f2c89a', glow: 0.76 } },
    { id: 'peach-evening', name: 'Peach evening', values: { dusk: '#3a2438', cloud: '#f6d2b4', haze: 0.42 } },
    { id: 'violet-afterglow', name: 'Violet afterglow', values: { dusk: '#1c1430', cloud: '#e8b8c8', glow: 0.58, speed: 0.22 } },
  ],
  fallback: 'radial-gradient(circle at 28% 34%, #ffd7a0, transparent 22%), radial-gradient(ellipse at 60% 48%, #f0c9a0, transparent 46%), linear-gradient(180deg, #2a1c38, #6a3d48)',
  colors: ['dusk', 'cloud', 'sun'],
  fragment,
});
