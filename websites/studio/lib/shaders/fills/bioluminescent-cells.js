import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.1 + u_speed * 0.32);
  vec2 flow = curl(p * 0.7 + vec2(t * 0.08, -t * 0.05));
  vec2 q = (p + flow * (0.12 + u_warp * 0.28)) * (2.6 * u_scale);
  vec2 n = floor(q);
  vec2 f = fract(q);
  float md = 8.0;
  float md2 = 8.0;
  vec2 mg = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(hash21(n + g), hash21(n + g + 23.1));
      o = 0.2 + 0.6 * o;
      o += 0.07 * vec2(sin(t + o.x * 6.0), cos(t * 0.9 + o.y * 6.0));
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) { md2 = md; md = d; mg = n + g; }
      else if (d < md2) { md2 = d; }
    }
  }
  float dist = sqrt(md);
  float edge = sqrt(md2) - dist;
  float membrane = 1.0 - smoothstep(0.0, 0.09, edge);
  float inner = 1.0 - smoothstep(0.0, 0.22, edge);
  float pulse = 0.58 + 0.42 * sin(t * 1.15 + hash21(mg) * 6.28);
  float nucleus = exp(-dist * dist * 28.0);
  float web = fbm(q * 0.55 + flow * 0.3);
  vec3 color = mix(u_color0, u_color0 + vec3(0.015, 0.03, 0.07), uv.y);
  color = mix(color, u_color1, 0.18 + 0.22 * web + 0.12 * inner);
  color += u_color1 * membrane * 0.28;
  color += u_color2 * membrane * pulse * (0.42 + u_glow * 0.55);
  color += u_color2 * nucleus * pulse * (0.22 + u_glow * 0.35);
  color += u_color2 * inner * 0.06;
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.26, 0.54, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'bioluminescent-cells',
  name: 'Bioluminescent cells',
  group: 'Crystals and voronoi',
  tags: ['cells', 'organic', 'glow', 'indigo'],
  stillTime: 8.1,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.32 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 2.2, step: 0.05, default: 1.2 },
    { key: 'warp', label: 'Drift', type: 'range', min: 0.1, max: 1.3, step: 0.05, default: 0.68 },
    { key: 'glow', label: 'Pulse', type: 'range', min: 0, max: 1, step: 0.05, default: 0.68 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.22, step: 0.01, default: 0.05 },
    { key: 'deep', label: 'Deep', type: 'color', default: '#050814' },
    { key: 'membrane', label: 'Membrane', type: 'color', default: '#1a4a8a' },
    { key: 'pulse', label: 'Pulse', type: 'color', default: '#4de0c8' },
  ],
  variations: [
    { id: 'abyss-bloom', name: 'Abyss bloom', values: { deep: '#03060f', membrane: '#163e78', pulse: '#5aefd4', glow: 0.76 } },
    { id: 'violet-culture', name: 'Violet culture', values: { deep: '#0a0614', membrane: '#4a2a7a', pulse: '#c48cff', warp: 0.78 } },
    { id: 'tide-pool', name: 'Tide pool', values: { deep: '#041018', membrane: '#1a6a78', pulse: '#8af0c8', grain: 0.04, speed: 0.26 } },
  ],
  fallback: 'radial-gradient(ellipse at 62% 38%, #4de0c8, transparent 36%), radial-gradient(ellipse at 30% 72%, #1a4a8a, transparent 50%), linear-gradient(170deg, #050814, #0a1830)',
  colors: ['deep', 'membrane', 'pulse'],
  fragment,
});
