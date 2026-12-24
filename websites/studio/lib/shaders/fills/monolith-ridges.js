import { fragmentSource } from '../glsl.js?v=110a354';

const fragment = fragmentSource(`
float ridgeHeight(vec2 xz){
  float drift = u_time * (0.04 + u_speed * 0.1) + (u_scroll - 0.5) * 0.85;
  vec2 q = xz * (0.55 * u_scale) + vec2(drift, drift * 0.35);
  float n = fbm(q);
  float r = 1.0 - abs(fbm(q * 1.7 + 4.2) * 2.0 - 1.0);
  float planes = abs(fract(q.x * 0.55 + n * 0.2) - 0.5);
  return n * 0.28 + r * (0.28 + u_warp * 0.34) + (0.18 - planes) * 0.22;
}

float ridgeMap(vec3 p){
  return p.y - ridgeHeight(p.xz);
}

vec3 ridgeNormal(vec3 p){
  vec2 e = vec2(0.018, 0.0);
  return normalize(vec3(
    ridgeMap(p + e.xyy) - ridgeMap(p - e.xyy),
    ridgeMap(p + e.yxy) - ridgeMap(p - e.yxy),
    ridgeMap(p + e.yyx) - ridgeMap(p - e.yyx)
  ));
}

void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float scroll = (u_scroll - 0.5) * 0.22;
  vec3 sky = mix(u_color2 * 0.55, u_color2, uv.y);
  sky += u_color1 * exp(-abs(uv.y - 0.42) * 4.0) * 0.08;
  vec3 ro = vec3(0.0, 0.72 + scroll, -1.15);
  vec3 rd = normalize(vec3(p.x, p.y - 0.08, 1.25));
  float travel = 0.08;
  float hit = 0.0;
  float maxSteps = mix(24.0, 32.0, u_quality);
  for (int i = 0; i < 32; i++) {
    if (float(i) >= maxSteps) break;
    vec3 pos = ro + rd * travel;
    float d = ridgeMap(pos);
    if (d < 0.003) { hit = 1.0; break; }
    travel += max(d * 0.72, 0.03);
    if (travel > 9.5) break;
  }
  vec3 color = sky;
  if (hit > 0.5) {
    vec3 pos = ro + rd * travel;
    vec3 n = ridgeNormal(pos);
    vec3 key = normalize(vec3(-0.45, 0.72, -0.28));
    float diff = clamp(dot(n, key), 0.0, 1.0);
    float slope = clamp(1.0 - n.y, 0.0, 1.0);
    color = mix(u_color0, u_color1, diff * 0.7 + slope * 0.18);
    color += u_color1 * pow(diff, 6.0) * u_glow * 0.28;
    float fog = 1.0 - exp(-travel * (0.12 + u_haze * 0.22));
    color = mix(color, u_color2, fog);
  } else {
    color = mix(sky, u_color2, u_haze * 0.18);
  }
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.2, 0.58, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'monolith-ridges',
  name: 'Monolith ridges',
  group: 'Raymarched forms',
  tags: ['raymarch', 'terrain', 'ridges', 'fog', 'scroll'],
  stillTime: 7.6,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.3 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 1.8, step: 0.05, default: 1.05 },
    { key: 'warp', label: 'Ridge', type: 'range', min: 0.15, max: 1.3, step: 0.05, default: 0.74 },
    { key: 'haze', label: 'Fog', type: 'range', min: 0, max: 1, step: 0.05, default: 0.52 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
    { key: 'stone', label: 'Stone', type: 'color', default: '#3a3d42' },
    { key: 'ridge', label: 'Ridge', type: 'color', default: '#c4b49a' },
    { key: 'sky', label: 'Sky', type: 'color', default: '#8aa0b0' },
  ],
  variations: [
    { id: 'basalt-dusk', name: 'Basalt dusk', values: { stone: '#2c3036', ridge: '#b7a48c', haze: 0.58 } },
    { id: 'sandstone', name: 'Sandstone', values: { stone: '#6a5340', ridge: '#e0c49a', glow: 0.48 } },
    { id: 'cold-slate', name: 'Cold slate', values: { stone: '#2a3338', ridge: '#9aafb4', haze: 0.64, speed: 0.24 } },
  ],
  fallback: 'linear-gradient(180deg, #8aa0b0 0%, #c4b49a 46%, #3a3d42 100%)',
  colors: ['stone', 'ridge', 'sky'],
  fragment,
});
