import { fragmentSource } from '../glsl.js?v=b117825';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.08 + u_speed * 0.28);
  vec2 wind = vec2(t * 0.18, t * 0.04);
  vec3 sea = mix(u_color0 * 0.7, u_color0, uv.y);
  vec3 sky = mix(u_color0, u_color1 * 0.55, smoothstep(0.18, 0.92, uv.y));
  vec3 color = mix(sea, sky, smoothstep(0.22, 0.48, uv.y));
  float horizon = smoothstep(0.28, 0.4, uv.y);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 q = vec2(p.x * (1.1 + fi * 0.18) * u_scale, uv.y * (1.6 + fi * 0.25));
    q += wind * (1.0 + fi * 0.22);
    q += curl(q * 0.7 + fi) * (0.18 + u_warp * 0.22);
    float n = fbm(q + vec2(fi * 2.4, -fi));
    float billow = smoothstep(0.38 - fi * 0.03, 0.72, n);
    float layer = billow * horizon * (0.42 + fi * 0.08);
    float shade = fbm(q * 1.6 + vec2(0.4, 0.2));
    vec3 cloud = mix(u_color1 * 0.55, u_color1, shade);
    float lining = smoothstep(0.52, 0.78, n) * (1.0 - smoothstep(0.42, 0.7, shade));
    cloud = mix(cloud, u_color2, lining * (0.35 + u_glow * 0.45));
    color = mix(color, cloud, layer * (0.55 + u_haze * 0.3));
  }
  float breakLight = exp(-pow((uv.y - 0.62) * 3.4, 2.0)) * (0.25 + 0.75 * fbm(vec2(p.x * 1.4 + t * 0.1, 2.2)));
  color += u_color2 * breakLight * u_glow * 0.22;
  float rain = fbm(vec2(uv.x * 18.0, uv.y * 3.0 - t * 1.4)) * u_haze * 0.08 * horizon;
  color -= vec3(rain);
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.22, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'coastal-squall',
  name: 'Coastal squall',
  group: 'Clouds and weather',
  tags: ['clouds', 'storm', 'ocean', 'weather'],
  stillTime: 8.4,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.36 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 2.0, step: 0.05, default: 1.08 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.3, step: 0.05, default: 0.68 },
    { key: 'haze', label: 'Rain haze', type: 'range', min: 0, max: 1, step: 0.05, default: 0.46 },
    { key: 'glow', label: 'Silver lining', type: 'range', min: 0, max: 1, step: 0.05, default: 0.62 },
    { key: 'sea', label: 'Sea', type: 'color', default: '#121820' },
    { key: 'cloud', label: 'Cloud', type: 'color', default: '#4a5562' },
    { key: 'silver', label: 'Silver', type: 'color', default: '#d5dde6' },
  ],
  variations: [
    { id: 'southern-front', name: 'Southern front', values: { sea: '#0e141c', cloud: '#3e4a58', glow: 0.7 } },
    { id: 'iron-rain', name: 'Iron rain', values: { sea: '#16181c', cloud: '#5a5e64', haze: 0.62, glow: 0.48 } },
    { id: 'late-break', name: 'Late break', values: { sea: '#182028', cloud: '#6a7380', glow: 0.78, speed: 0.28 } },
  ],
  fallback: 'radial-gradient(ellipse at 70% 28%, #d5dde6, transparent 36%), linear-gradient(180deg, #4a5562 0%, #2a333c 48%, #121820 100%)',
  colors: ['sea', 'cloud', 'silver'],
  fragment,
});
