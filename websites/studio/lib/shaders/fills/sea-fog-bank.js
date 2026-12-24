import { fragmentSource } from '../glsl.js?v=9c3b0e2';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.05 + u_speed * 0.18);
  vec3 sea = mix(u_color0 * 0.75, u_color0, uv.y);
  vec3 sky = mix(u_color2 * 0.7, u_color2, uv.y);
  vec3 color = mix(sea, sky, smoothstep(0.34, 0.52, uv.y));
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float band = 0.3 + fi * 0.08;
    vec2 q = vec2(uv.x * (1.4 + fi * 0.25) * u_scale + t * (0.12 + fi * 0.04), uv.y * 2.2 + fi);
    q += curl(q * 0.8) * (0.12 + u_warp * 0.16);
    float n = fbm(q);
    float mist = smoothstep(0.28, 0.7, n) * exp(-abs(uv.y - band) * (5.5 - fi * 0.4));
    mist *= 0.35 + u_haze * 0.5;
    vec3 fog = mix(u_color1, u_color2, 0.35 + fi * 0.12);
    color = mix(color, fog, mist);
  }
  float horizon = exp(-abs(uv.y - 0.4) * 9.0);
  color += u_color2 * horizon * 0.12;
  float roll = fbm(vec2(uv.x * 2.0 * u_scale + t * 0.2, uv.y * 1.4));
  color = mix(color, u_color1, roll * u_haze * 0.16 * (1.0 - smoothstep(0.28, 0.55, uv.y)));
  color += grain(uv, u_grain);
  float vignette = clamp(1.04 - length(p) * 0.16, 0.62, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'sea-fog-bank',
  name: 'Sea fog bank',
  group: 'Clouds and weather',
  tags: ['fog', 'mist', 'coast', 'calm'],
  stillTime: 10.2,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.24 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 1.9, step: 0.05, default: 1.0 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.2, step: 0.05, default: 0.52 },
    { key: 'haze', label: 'Mist', type: 'range', min: 0.1, max: 1, step: 0.05, default: 0.66 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.2, step: 0.01, default: 0.04 },
    { key: 'sea', label: 'Sea', type: 'color', default: '#1a2830' },
    { key: 'mist', label: 'Mist', type: 'color', default: '#c5d0d4' },
    { key: 'horizon', label: 'Horizon', type: 'color', default: '#8aa0a8' },
  ],
  variations: [
    { id: 'morning-bank', name: 'Morning bank', values: { sea: '#1c2c34', mist: '#d0d8da', haze: 0.72 } },
    { id: 'cold-harbour', name: 'Cold harbour', values: { sea: '#142028', mist: '#b7c6cc', horizon: '#7d939c' } },
    { id: 'thin-veil', name: 'Thin veil', values: { sea: '#223038', mist: '#d8e0e2', haze: 0.48, warp: 0.4 } },
  ],
  fallback: 'linear-gradient(180deg, #8aa0a8 0%, #c5d0d4 38%, #8aa0a8 48%, #1a2830 100%)',
  colors: ['sea', 'mist', 'horizon'],
  fragment,
});
