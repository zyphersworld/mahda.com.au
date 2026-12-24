import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
uniform float u_orbit;

float torusMap(vec3 p){
  float yaw = (u_pointer.x - 0.5) * 1.25 * u_orbit + u_time * (0.07 + u_speed * 0.16);
  float pitch = 0.42 + (u_pointer.y - 0.5) * 0.48 * u_orbit;
  p.xz = rot2(yaw) * p.xz;
  p.yz = rot2(pitch) * p.yz;
  p.xy = rot2(0.62) * p.xy;
  vec2 q = vec2(length(p.xz) - 0.58 * u_scale, p.y);
  return length(q) - 0.205;
}

vec3 torusNormal(vec3 p){
  vec2 e = vec2(0.0022, 0.0);
  return normalize(vec3(
    torusMap(p + e.xyy) - torusMap(p - e.xyy),
    torusMap(p + e.yxy) - torusMap(p - e.yxy),
    torusMap(p + e.yyx) - torusMap(p - e.yyx)
  ));
}

void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 studio = mix(u_color2 * 0.18, u_color2 * 0.42, uv.y);
  studio += u_color1 * exp(-length(p - vec2(0.18, 0.22)) * 2.4) * 0.12;
  vec3 ro = vec3(0.0, 0.08, 2.35);
  vec3 rd = normalize(vec3(p, -1.42));
  float travel = 0.0;
  float hit = 0.0;
  float maxSteps = mix(24.0, 32.0, u_quality);
  for (int i = 0; i < 32; i++) {
    if (float(i) >= maxSteps) break;
    vec3 pos = ro + rd * travel;
    float d = torusMap(pos);
    if (d < 0.0014) { hit = 1.0; break; }
    travel += d;
    if (travel > 6.4) break;
  }
  vec3 color = studio;
  if (hit > 0.5) {
    vec3 pos = ro + rd * travel;
    vec3 n = torusNormal(pos);
    vec3 view = normalize(ro - pos);
    vec3 key = normalize(vec3(-0.42, 0.78, 0.48));
    vec3 rimDir = normalize(vec3(0.62, 0.18, -0.55));
    float diff = clamp(dot(n, key), 0.0, 1.0);
    float spec = pow(clamp(dot(reflect(-key, n), view), 0.0, 1.0), 28.0 + u_shimmer * 36.0);
    float rim = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 2.4);
    float fresnel = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.2);
    color = u_color0 * (0.18 + diff * 0.42);
    color += u_color1 * rim * (0.38 + u_glow * 0.55);
    color += u_color1 * clamp(dot(n, rimDir), 0.0, 1.0) * 0.16;
    color += mix(u_color1, vec3(0.92), 0.55) * spec * (0.28 + u_shimmer * 0.55);
    color += u_color2 * fresnel * 0.18;
    float floorGlow = exp(-abs(uv.y - 0.18) * 7.0) * 0.12;
    color += u_color1 * floorGlow * u_glow;
  } else {
    float shadow = exp(-length(p * vec2(1.0, 2.4) - vec2(0.0, -0.28)) * 3.2);
    color = mix(studio, u_color0, shadow * 0.35);
  }
  color += grain(uv, u_grain);
  float vignette = clamp(1.08 - length(p) * 0.26, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'obsidian-torus',
  name: 'Obsidian torus',
  group: 'Raymarched forms',
  tags: ['raymarch', 'torus', 'obsidian', 'pointer'],
  stillTime: 6.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.34 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.72, max: 1.35, step: 0.01, default: 1.0 },
    { key: 'glow', label: 'Rim light', type: 'range', min: 0, max: 1, step: 0.05, default: 0.68 },
    { key: 'shimmer', label: 'Gloss', type: 'range', min: 0, max: 1, step: 0.05, default: 0.62 },
    { key: 'orbit', label: 'Pointer orbit', type: 'toggle', default: true },
    { key: 'stone', label: 'Stone', type: 'color', default: '#0c0d12' },
    { key: 'rim', label: 'Rim', type: 'color', default: '#9eb4d4' },
    { key: 'studio', label: 'Studio', type: 'color', default: '#1a1e28' },
  ],
  variations: [
    { id: 'gallery-black', name: 'Gallery black', values: { stone: '#08090d', rim: '#c5d4ea', studio: '#161820', glow: 0.74, shimmer: 0.7 } },
    { id: 'blue-hour', name: 'Blue hour', values: { stone: '#0a1018', rim: '#7aa0d8', studio: '#121820', glow: 0.62, speed: 0.28 } },
    { id: 'warm-rim', name: 'Warm rim', values: { stone: '#120e0c', rim: '#e0b48a', studio: '#1c1612', shimmer: 0.54 } },
  ],
  fallback: 'radial-gradient(ellipse at 62% 38%, #9eb4d4, transparent 28%), radial-gradient(ellipse at 50% 52%, #1a1d26, transparent 42%), linear-gradient(165deg, #1a1e28, #0c0d12)',
  colors: ['stone', 'rim', 'studio'],
  fragment,
});
