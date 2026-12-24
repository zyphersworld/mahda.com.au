import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 aspect = vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 p = (uv - 0.5) * aspect * u_scale;
  vec2 pointer = (u_pointer - 0.5) * aspect;
  float t = u_time * (0.08 + u_speed * 0.28);
  vec2 q = p + pointer * 0.14;
  float n = fbm(q * 1.15 + vec2(t * 0.05, -t * 0.04));
  q += vec2(sin(q.y * 2.6 + t + n * 1.4), cos(q.x * 2.2 - t * 0.7)) * (0.1 + u_warp * 0.14);
  float foldA = sin(q.x * 5.4 + q.y * 1.8 + n * 2.6 + t * 0.28);
  float foldB = sin(q.y * 7.2 - q.x * 1.6 + n * 1.8 - t * 0.22);
  float silk = 0.5 + 0.5 * foldA;
  float crease = pow(1.0 - abs(foldA), 3.2);
  float ridge = pow(1.0 - abs(foldB), 4.0);
  float iris = 0.5 + 0.5 * sin(foldA * 4.2 + foldB * 2.6 + n * 3.0 + u_shimmer * 2.0);
  float sheen = crease * 0.7 + ridge * 0.45;
  vec3 color = mix(u_color0, u_color1, silk * 0.72 + n * 0.18);
  color = mix(color, u_color2, iris * sheen * (0.4 + u_glow * 0.45));
  color += u_color2 * sheen * u_glow * 0.28;
  color += grain(uv, u_grain * 0.8);
  float vignette = clamp(1.06 - length(p) * 0.2, 0.58, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'silk-turbulence',
  name: 'Silk turbulence',
  group: 'Domain-warped noise',
  tags: ['silk', 'iridescent', 'pointer', 'fold'],
  stillTime: 6.5,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.34 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.1, step: 0.05, default: 1.06 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.12, max: 1.35, step: 0.05, default: 0.7 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.58 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
    { key: 'silk', label: 'Silk', type: 'color', default: '#1a1220' },
    { key: 'fold', label: 'Fold', type: 'color', default: '#6a4a78' },
    { key: 'sheen', label: 'Sheen', type: 'color', default: '#c9a0c4' },
  ],
  variations: [
    { id: 'plum-fold', name: 'Plum fold', values: { silk: '#160e1c', fold: '#5a3a6a', sheen: '#d4a8d0', glow: 0.64 } },
    { id: 'sea-silk', name: 'Sea silk', values: { silk: '#0e181c', fold: '#2a5860', sheen: '#8ec8c4', shimmer: 0.56, warp: 0.76 } },
    { id: 'champagne', name: 'Champagne', values: { silk: '#1c1612', fold: '#6a5040', sheen: '#e0c8a0', glow: 0.5, speed: 0.26 } },
  ],
  fallback: 'radial-gradient(ellipse at 68% 32%, #c9a0c4, transparent 42%), linear-gradient(155deg, #1a1220, #6a4a78 52%, #1a1220)',
  colors: ['silk', 'fold', 'sheen'],
  fragment,
});
