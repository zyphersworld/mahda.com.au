import { fragmentSource } from '../glsl.js?v=9c3b0e2';

const fragment = fragmentSource(`
uniform float u_folds;

void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.1 + u_speed * 0.28);
  float folds = 6.0 + u_folds * 2.0;
  float r = length(p);
  float a = atan(p.y, p.x) + t * 0.1;
  float sector = 6.2831853 / folds;
  a = abs(mod(a + sector * 0.5, sector) - sector * 0.5);
  vec2 q = vec2(cos(a), sin(a)) * r * u_scale;
  float petals = 0.0;
  float veins = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float rad = 0.16 + fi * 0.11;
    vec2 local = q - vec2(rad, 0.0);
    local = rot2(0.35 + fi * 0.2 + u_warp * 0.15) * local;
    float n = fbm(local * 3.2 + fi + t * 0.04);
    float lobe = exp(-pow(local.x * (5.4 - fi * 0.4), 2.0)) * exp(-pow(local.y * (9.0 + fi), 2.0));
    petals += lobe * (0.55 + n * 0.35);
    veins += lobe * (1.0 - smoothstep(0.04, 0.16, abs(n - 0.5)));
  }
  petals = clamp(petals, 0.0, 1.0);
  float bloom = exp(-r * 4.4);
  vec3 color = u_color0;
  color = mix(color, u_color1, petals * 0.88);
  color = mix(color, u_color2, clamp(veins * 0.55 + bloom * 0.4, 0.0, 1.0));
  color += u_color2 * (petals * 0.16 + bloom * 0.28) * u_glow;
  color += grain(uv, u_grain);
  float vignette = clamp(1.08 - r * 0.32, 0.52, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'kaleidoscope-bloom',
  name: 'Kaleidoscope bloom',
  group: 'Fractals',
  tags: ['fractal', 'kaleidoscope', 'petal', 'glow'],
  stillTime: 5.5,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.3 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 2.0, step: 0.05, default: 1.08 },
    { key: 'warp', label: 'Fold', type: 'range', min: 0.1, max: 1.2, step: 0.05, default: 0.62 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.64 },
    { key: 'folds', label: 'Folds', type: 'select', options: [['six', 'Six'], ['eight', 'Eight'], ['ten', 'Ten']], default: 'eight' },
    { key: 'night', label: 'Night', type: 'color', default: '#100c16' },
    { key: 'petal', label: 'Petal', type: 'color', default: '#e08ab4' },
    { key: 'bloom', label: 'Bloom', type: 'color', default: '#ffd8ea' },
  ],
  variations: [
    { id: 'rose-window', name: 'Rose window', values: { folds: 'eight', petal: '#e898bc', glow: 0.7 } },
    { id: 'six-petal', name: 'Six petal', values: { folds: 'six', night: '#120e14', petal: '#f0b48a' } },
    { id: 'ten-star', name: 'Ten star', values: { folds: 'ten', petal: '#b8a0e8', bloom: '#efe4ff', glow: 0.7 } },
  ],
  fallback: 'radial-gradient(circle at 50% 50%, #ffd8ea, transparent 18%), radial-gradient(circle at 50% 50%, #e08ab4, transparent 42%), linear-gradient(160deg, #100c16, #2a1830)',
  colors: ['night', 'petal', 'bloom'],
  fragment,
});
