import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
float dropRing(vec2 gv, vec2 id, float t){
  float rnd = hash21(id);
  float rnd2 = hash21(id + 4.7);
  float rnd3 = hash21(id + 9.1);
  if (rnd3 < 0.28) return 0.0;
  vec2 centre = vec2(rnd, rnd2) - 0.5;
  float age = fract(t * (0.16 + rnd * 0.14) + rnd);
  vec2 local = gv - centre;
  float dist = length(local);
  float radius = age * (0.28 + rnd2 * 0.16);
  float ring = exp(-abs(dist - radius) * 34.0) * (1.0 - age) * (0.7 + rnd * 0.4);
  float splash = exp(-dist * dist * 90.0) * (1.0 - age) * 0.5;
  float second = exp(-abs(dist - radius * 0.62) * 42.0) * (1.0 - age) * 0.34;
  return ring + splash + second;
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 aspect = vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 p = (uv - 0.5) * aspect;
  float t = u_time * (0.35 + u_speed * 0.7);
  float slate = fbm(uv * 6.4 * u_scale);
  float wet = fbm(uv * 3.1 + vec2(0.2, -0.1));
  vec3 color = mix(u_color0, u_color1, slate * 0.42 + wet * 0.28);
  vec2 gridUv = uv * aspect * (4.6 * u_scale);
  vec2 gv = fract(gridUv) - 0.5;
  vec2 id = floor(gridUv);
  float rings = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      rings += dropRing(gv - offset, id + offset, t);
    }
  }
  vec2 pd = (uv - u_pointer) * aspect;
  float pAge = fract(t * 0.2);
  rings += exp(-abs(length(pd) - pAge * 0.26) * 34.0) * (1.0 - pAge) * 0.75;
  color += u_color2 * rings * (0.38 + u_glow * 0.5);
  float sheen = pow(smoothstep(0.32, 0.92, wet), 1.7) * (0.1 + u_shimmer * 0.2);
  color += u_color2 * sheen;
  color += grain(uv, u_grain);
  float vignette = clamp(1.05 - length(p) * 0.22, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'rain-on-slate',
  name: 'Rain on slate',
  group: 'Water and caustics',
  tags: ['rain', 'slate', 'ripple', 'pointer'],
  stillTime: 4.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.15, step: 0.05, default: 0.4 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.0, step: 0.05, default: 1.05 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.58 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.44 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.22, step: 0.01, default: 0.06 },
    { key: 'slate', label: 'Slate', type: 'color', default: '#14181c' },
    { key: 'wet', label: 'Wet', type: 'color', default: '#2a343c' },
    { key: 'sheen', label: 'Sheen', type: 'color', default: '#a8b8c4' },
  ],
  variations: [
    { id: 'night-shower', name: 'Night shower', values: { slate: '#101418', wet: '#243038', sheen: '#9aafbc', glow: 0.62 } },
    { id: 'harbour-drizzle', name: 'Harbour drizzle', values: { slate: '#12181a', wet: '#2a3c40', sheen: '#b0c4c0', shimmer: 0.5 } },
    { id: 'warm-slate', name: 'Warm slate', values: { slate: '#1a1614', wet: '#342c28', sheen: '#c4b4a4', speed: 0.32, grain: 0.05 } },
  ],
  fallback: 'radial-gradient(circle at 32% 40%, #a8b8c4, transparent 12%), radial-gradient(circle at 68% 62%, #a8b8c4, transparent 10%), linear-gradient(160deg, #14181c, #2a343c)',
  colors: ['slate', 'wet', 'sheen'],
  fragment,
});
