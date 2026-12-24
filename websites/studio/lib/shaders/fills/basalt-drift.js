import { fragmentSource } from '../glsl.js?v=9c3b0e2';

const fragment = fragmentSource(`
float ridge(vec2 p){
  float n = fbm(p);
  float r = 1.0 - abs(n * 2.0 - 1.0);
  return r * r;
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0) * u_scale;
  float t = u_time * (0.05 + u_speed * 0.2);
  vec2 q = p + vec2(t * 0.04, -t * 0.03);
  q += vec2(fbm(q * 0.8), fbm(q * 0.8 + 2.7)) * u_warp * 0.34;
  float height = ridge(q * 1.35) * 0.74 + ridge(q * 2.4 + 1.8) * 0.26;
  float e = 0.03;
  float hx = ridge((q + vec2(e, 0.0)) * 1.35) - ridge((q - vec2(e, 0.0)) * 1.35);
  float hy = ridge((q + vec2(0.0, e)) * 1.35) - ridge((q - vec2(0.0, e)) * 1.35);
  vec3 nrm = normalize(vec3(-hx * 2.4, -hy * 2.4, 0.22));
  vec3 light = normalize(vec3(-0.42, 0.48, 0.76));
  float diff = clamp(dot(nrm, light), 0.0, 1.0);
  float spec = pow(clamp(dot(reflect(-light, nrm), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 18.0);
  float rim = pow(1.0 - clamp(nrm.z, 0.0, 1.0), 1.8);
  vec3 color = mix(u_color0, u_color1, 0.18 + height * 0.62 + diff * 0.28);
  color += u_color1 * diff * 0.22;
  color += u_color2 * (rim * 0.28 + spec * 0.55) * (0.35 + u_glow * 0.65);
  color += grain(uv, u_grain);
  float vignette = clamp(1.05 - length(p) * 0.22, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'basalt-drift',
  name: 'Basalt drift',
  group: 'Domain-warped noise',
  tags: ['basalt', 'stone', 'noise', 'rim'],
  stillTime: 9.0,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.24 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.0, step: 0.05, default: 1.12 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.3, step: 0.05, default: 0.66 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.62 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.24, step: 0.01, default: 0.07 },
    { key: 'stone', label: 'Stone', type: 'color', default: '#161418' },
    { key: 'fold', label: 'Fold', type: 'color', default: '#3a363e' },
    { key: 'rim', label: 'Rim', type: 'color', default: '#c4b49a' },
  ],
  variations: [
    { id: 'night-flow', name: 'Night flow', values: { stone: '#100e12', fold: '#2c2830', rim: '#b8a890', glow: 0.56 } },
    { id: 'iron-sheen', name: 'Iron sheen', values: { stone: '#121416', fold: '#343a40', rim: '#c8ccd0', warp: 0.74 } },
    { id: 'warm-scoria', name: 'Warm scoria', values: { stone: '#181412', fold: '#46362e', rim: '#d0aa80', grain: 0.08, speed: 0.2 } },
  ],
  fallback: 'radial-gradient(ellipse at 30% 20%, #c4b49a, transparent 28%), linear-gradient(150deg, #161418, #3a363e 55%, #161418)',
  colors: ['stone', 'fold', 'rim'],
  fragment,
});
