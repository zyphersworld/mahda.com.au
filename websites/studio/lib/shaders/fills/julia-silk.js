import { fragmentSource } from '../glsl.js?v=b117825';

const fragment = fragmentSource(`
uniform float u_form;

void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.08 + u_speed * 0.22);
  vec2 z = p * (1.55 * u_scale);
  vec2 morph = (u_pointer - 0.5) * 0.2 * u_warp;
  vec2 c = vec2(-0.745, 0.186) + morph + vec2(0.028 * sin(t), 0.022 * cos(t * 0.8));
  if (u_form > 1.5) c = vec2(-0.8, 0.156) + morph * 0.8;
  else if (u_form > 0.5) c = vec2(-0.4, 0.6) + morph;
  float iter = 0.0;
  float mag = 0.0;
  vec2 last = z;
  for (int i = 0; i < 28; i++) {
    last = z;
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
    mag = dot(z, z);
    if (mag > 16.0) break;
    iter += 1.0;
  }
  float escaped = step(16.0, mag);
  float smoothIter = iter;
  if (escaped > 0.5) smoothIter = iter + 1.0 - log2(max(log2(sqrt(mag)), 0.0001));
  float potential = escaped * (smoothIter / 28.0);
  float silk = escaped * (0.22 + 0.78 * (0.5 + 0.5 * sin(smoothIter * 0.72)));
  float ribbon = escaped * pow(0.5 + 0.5 * cos(smoothIter * 0.95), 1.4);
  float edge = escaped * exp(-abs(smoothIter - 8.0) * 0.18);
  float inside = 1.0 - escaped;
  float vein = inside * (0.35 + 0.65 * (0.5 + 0.5 * sin(length(last) * 18.0)));
  vec3 far = mix(u_color0, u_color1, 0.22);
  vec3 color = mix(far, u_color1, silk);
  color = mix(color, u_color2, ribbon * 0.75);
  color += u_color2 * edge * (0.2 + u_glow * 0.3);
  color = mix(color, mix(u_color0, u_color1, 0.16 + vein * 0.2), inside);
  color = mix(u_color0, color, escaped * (0.35 + 0.65 * smoothstep(0.0, 0.35, potential)) + inside);
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.2, 0.58, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'julia-silk',
  name: 'Julia silk',
  group: 'Fractals',
  tags: ['fractal', 'julia', 'silk', 'pointer'],
  stillTime: 4.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.26 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 2.2, step: 0.05, default: 1.12 },
    { key: 'warp', label: 'Morph', type: 'range', min: 0, max: 1.2, step: 0.05, default: 0.7 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
    { key: 'form', label: 'Form', type: 'select', options: [['silk', 'Silk'], ['spiral', 'Spiral'], ['dendrite', 'Dendrite']], default: 'silk' },
    { key: 'ink', label: 'Ink', type: 'color', default: '#120e18' },
    { key: 'silk', label: 'Silk', type: 'color', default: '#c9a0d8' },
    { key: 'band', label: 'Band', type: 'color', default: '#e8d0a8' },
  ],
  variations: [
    { id: 'lilac-silk', name: 'Lilac silk', values: { form: 'silk', ink: '#100c16', silk: '#d0a8e0' } },
    { id: 'sea-spiral', name: 'Sea spiral', values: { form: 'spiral', ink: '#0c1418', silk: '#8ec8d0', glow: 0.56 } },
    { id: 'ink-dendrite', name: 'Ink dendrite', values: { form: 'dendrite', ink: '#0e0c10', silk: '#d8c8b0', warp: 0.55 } },
  ],
  fallback: 'radial-gradient(ellipse at 50% 50%, #c9a0d8, transparent 36%), radial-gradient(ellipse at 62% 42%, #e8d0a8, transparent 28%), linear-gradient(160deg, #120e18, #2a2034)',
  colors: ['ink', 'silk', 'band'],
  fragment,
});
