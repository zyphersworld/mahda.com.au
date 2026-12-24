import { fragmentSource } from '../glsl.js?v=9c3b0e2';

const fragment = fragmentSource(`
float starsAt(vec2 uv, float density, float size, vec2 drift){
  vec2 grid = (uv + drift) * density;
  vec2 cell = floor(grid);
  vec2 local = fract(grid) - 0.5;
  vec2 jitter = vec2(hash21(cell), hash21(cell + 8.1)) - 0.5;
  local -= jitter * 0.62;
  float present = step(0.958, hash21(cell + 1.7));
  float spark = exp(-dot(local, local) * size);
  float mag = 0.25 + 0.75 * hash21(cell + 4.8);
  return present * spark * mag;
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 pointer = u_pointer - 0.5;
  float t = u_time * (0.05 + u_speed * 0.18);
  vec3 color = mix(u_color0, u_color0 + vec3(0.015, 0.02, 0.045), uv.y);
  float horizon = exp(-abs(uv.y - 0.2) * 6.4);
  float air = fbm(vec2(uv.x * 2.4 + t * 0.03, uv.y * 1.2));
  color += u_color2 * horizon * (0.22 + u_haze * 0.34) * (0.7 + 0.3 * air);
  color += u_color2 * exp(-abs(uv.y - 0.18) * 18.0) * 0.16 * u_glow;
  vec2 nearDrift = vec2(t * 0.014, t * 0.004) + pointer * 0.04;
  vec2 farDrift = vec2(t * 0.006, t * 0.002) + pointer * 0.016;
  float nearStars = starsAt(uv * u_scale, 34.0, 42.0, nearDrift);
  float farStars = starsAt(uv * u_scale, 68.0, 56.0, farDrift);
  color += u_color1 * (nearStars * 1.05 + farStars * 0.62);
  float milky = fbm(p * 1.5 + vec2(0.4, 0.1));
  color += u_color1 * smoothstep(0.58, 0.84, milky) * 0.07 * (1.0 - horizon);
  color += grain(uv, u_grain);
  float vignette = clamp(1.08 - length(p) * 0.26, 0.52, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'orbital-starfield',
  name: 'Orbital starfield',
  group: 'Space',
  tags: ['stars', 'orbit', 'space', 'pointer'],
  stillTime: 8.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.22 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 1.8, step: 0.05, default: 1.0 },
    { key: 'glow', label: 'Horizon glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
    { key: 'haze', label: 'Atmosphere', type: 'range', min: 0, max: 1, step: 0.05, default: 0.52 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.18, step: 0.01, default: 0.03 },
    { key: 'space', label: 'Space', type: 'color', default: '#03050a' },
    { key: 'star', label: 'Star', type: 'color', default: '#e8eef8' },
    { key: 'horizon', label: 'Horizon', type: 'color', default: '#3a6a9a' },
  ],
  variations: [
    { id: 'low-orbit', name: 'Low orbit', values: { space: '#02040a', star: '#eef2fa', horizon: '#3a6a9a', haze: 0.56 } },
    { id: 'amber-limb', name: 'Amber limb', values: { space: '#06050a', star: '#f4ead8', horizon: '#a86838', glow: 0.68 } },
    { id: 'polar-night', name: 'Polar night', values: { space: '#03060c', star: '#d8e8f4', horizon: '#2a7a78', grain: 0.02, speed: 0.18 } },
  ],
  fallback: 'radial-gradient(ellipse at 50% 86%, #3a6a9a, transparent 38%), radial-gradient(circle at 22% 28%, #e8eef8, transparent 2%), radial-gradient(circle at 70% 40%, #e8eef8, transparent 1.5%), linear-gradient(180deg, #03050a, #071018)',
  colors: ['space', 'star', 'horizon'],
  fragment,
});
