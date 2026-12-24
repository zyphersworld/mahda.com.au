import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
float starLayer(vec2 uv, float density, float size){
  vec2 grid = uv * density;
  vec2 cell = floor(grid);
  vec2 local = fract(grid) - 0.5;
  float present = step(0.986, hash21(cell));
  float spark = exp(-dot(local, local) * size);
  float twinkle = 0.55 + 0.45 * sin(u_time * (0.6 + hash21(cell + 2.2) * 0.8) + hash21(cell) * 6.28);
  return present * spark * twinkle * (0.4 + 0.6 * hash21(cell + 5.5));
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.06 + u_speed * 0.2);
  float scroll = (u_scroll - 0.5);
  vec2 q = p * u_scale + vec2(t * 0.03, scroll * 0.18);
  q += (fbm(q * 0.7) - 0.5) * u_warp * 0.22;
  float dustA = fbm(q * 1.15 + vec2(t * 0.04, -t * 0.02));
  float dustB = fbm(q * 1.85 - vec2(1.7, t * 0.03) + scroll * 0.08);
  float dustC = fbm(q * 0.72 + vec2(-t * 0.02, scroll * 0.12));
  float veil = smoothstep(0.28, 0.78, dustA * 0.62 + dustB * 0.38);
  float ridge = smoothstep(0.42, 0.08, abs(dustB - 0.5)) * veil;
  vec3 color = mix(u_color0, u_color0 + vec3(0.02, 0.015, 0.04), uv.y);
  color = mix(color, u_color1, veil * 0.72);
  color += u_color2 * ridge * (0.22 + u_glow * 0.38);
  color += u_color1 * dustC * 0.12;
  float stars = starLayer(uv + vec2(scroll * 0.02, t * 0.004), 42.0, 28.0);
  stars += starLayer(uv * 1.35 + vec2(-scroll * 0.04, 0.2), 68.0, 36.0) * 0.7;
  color += vec3(stars) * (0.55 + 0.25 * u_glow);
  color += u_color2 * exp(-2.6 * length(p - vec2(0.22, 0.08))) * 0.12 * u_glow;
  color += grain(uv, u_grain);
  float vignette = clamp(1.07 - length(p) * 0.24, 0.54, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'deep-nebula-veil',
  name: 'Deep nebula veil',
  group: 'Space',
  tags: ['nebula', 'stars', 'space', 'scroll'],
  stillTime: 9.6,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.26 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.65, max: 2.1, step: 0.05, default: 1.05 },
    { key: 'warp', label: 'Dust', type: 'range', min: 0.15, max: 1.3, step: 0.05, default: 0.7 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.2, step: 0.01, default: 0.04 },
    { key: 'space', label: 'Space', type: 'color', default: '#05060c' },
    { key: 'dust', label: 'Dust', type: 'color', default: '#4a2a6a' },
    { key: 'ember', label: 'Ember', type: 'color', default: '#c46a4a' },
  ],
  variations: [
    { id: 'violet-drift', name: 'Violet drift', values: { space: '#04050c', dust: '#4a2a6a', ember: '#c46a4a', glow: 0.66 } },
    { id: 'teal-nursery', name: 'Teal nursery', values: { space: '#04080c', dust: '#1a5a68', ember: '#d4a060', warp: 0.78 } },
    { id: 'ember-veil', name: 'Ember veil', values: { space: '#08060a', dust: '#6a3048', ember: '#e08858', grain: 0.03, speed: 0.22 } },
  ],
  fallback: 'radial-gradient(ellipse at 68% 32%, #c46a4a, transparent 34%), radial-gradient(ellipse at 30% 64%, #4a2a6a, transparent 52%), linear-gradient(180deg, #05060c, #0c1020)',
  colors: ['space', 'dust', 'ember'],
  fragment,
});
