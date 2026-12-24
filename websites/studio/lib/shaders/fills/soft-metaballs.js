import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
float blobMap(vec3 p){
  float t = u_time * (0.18 + u_speed * 0.42);
  vec3 a = vec3(sin(t * 0.7) * 0.38, cos(t * 0.55) * 0.22, sin(t * 0.4) * 0.16);
  vec3 b = vec3(cos(t * 0.62 + 1.4) * 0.42, sin(t * 0.48) * 0.26, cos(t * 0.36) * 0.18);
  vec3 c = vec3(sin(t * 0.5 + 2.2) * 0.28, cos(t * 0.66 + 0.8) * 0.3, sin(t * 0.58) * 0.2);
  vec3 d = vec3(cos(t * 0.44 + 0.5) * 0.22, sin(t * 0.72 + 1.7) * 0.18, 0.12);
  float k = 0.22 + u_warp * 0.28;
  float s = 999.0;
  s = smin(s, length(p - a) - 0.28 * u_scale, k);
  s = smin(s, length(p - b) - 0.24 * u_scale, k);
  s = smin(s, length(p - c) - 0.22 * u_scale, k);
  s = smin(s, length(p - d) - 0.18 * u_scale, k * 0.85);
  return s;
}

vec3 blobNormal(vec3 p){
  vec2 e = vec2(0.0024, 0.0);
  return normalize(vec3(
    blobMap(p + e.xyy) - blobMap(p - e.xyy),
    blobMap(p + e.yxy) - blobMap(p - e.yxy),
    blobMap(p + e.yyx) - blobMap(p - e.yyx)
  ));
}

void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 studio = mix(u_color2 * 0.55, u_color2, uv.y);
  studio += u_color1 * exp(-length(p - vec2(-0.28, 0.26)) * 2.1) * 0.16;
  vec3 ro = vec3(0.0, 0.04, 2.15);
  vec3 rd = normalize(vec3(p, -1.38));
  float travel = 0.0;
  float hit = 0.0;
  float maxSteps = mix(24.0, 32.0, u_quality);
  for (int i = 0; i < 32; i++) {
    if (float(i) >= maxSteps) break;
    vec3 pos = ro + rd * travel;
    float d = blobMap(pos);
    if (d < 0.0016) { hit = 1.0; break; }
    travel += max(d, 0.012);
    if (travel > 5.8) break;
  }
  vec3 color = studio;
  if (hit > 0.5) {
    vec3 pos = ro + rd * travel;
    vec3 n = blobNormal(pos);
    vec3 view = normalize(ro - pos);
    vec3 key = normalize(vec3(-0.35, 0.72, 0.58));
    vec3 fill = normalize(vec3(0.55, 0.12, 0.4));
    float diff = clamp(dot(n, key), 0.0, 1.0);
    float wrap = clamp(dot(n, fill) * 0.5 + 0.5, 0.0, 1.0);
    float spec = pow(clamp(dot(reflect(-key, n), view), 0.0, 1.0), 22.0);
    float rim = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 2.1);
    color = mix(u_color0, u_color1, diff * 0.72 + wrap * 0.22);
    color += u_color1 * rim * (0.22 + u_glow * 0.4);
    color += vec3(0.92, 0.9, 0.86) * spec * (0.18 + u_glow * 0.28);
    color = mix(color, u_color2, u_haze * 0.12);
  }
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.22, 0.58, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'soft-metaballs',
  name: 'Soft metaballs',
  group: 'Raymarched forms',
  tags: ['raymarch', 'metaballs', 'liquid', 'studio'],
  stillTime: 8.1,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.38 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.75, max: 1.3, step: 0.01, default: 1.02 },
    { key: 'warp', label: 'Blend', type: 'range', min: 0.1, max: 1.2, step: 0.05, default: 0.72 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.54 },
    { key: 'haze', label: 'Haze', type: 'range', min: 0, max: 1, step: 0.05, default: 0.28 },
    { key: 'gel', label: 'Gel', type: 'color', default: '#3a6d78' },
    { key: 'core', label: 'Core', type: 'color', default: '#d7efe8' },
    { key: 'studio', label: 'Studio', type: 'color', default: '#cfc4b6' },
  ],
  variations: [
    { id: 'sea-glass', name: 'Sea glass', values: { gel: '#2f6d74', core: '#d9f3ea', warp: 0.78 } },
    { id: 'rose-latex', name: 'Rose latex', values: { gel: '#8a4d62', core: '#f0d2d8', glow: 0.6 } },
    { id: 'amber-oil', name: 'Amber oil', values: { gel: '#8a5a28', core: '#f0d7a4', haze: 0.36, speed: 0.3 } },
  ],
  fallback: 'radial-gradient(circle at 38% 46%, #d7efe8, transparent 22%), radial-gradient(circle at 62% 54%, #3a6d78, transparent 34%), linear-gradient(160deg, #d9cfc2, #8aa8a4)',
  colors: ['gel', 'core', 'studio'],
  fragment,
});
