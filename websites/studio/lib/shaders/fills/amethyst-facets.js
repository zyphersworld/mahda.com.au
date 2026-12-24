import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 pointer = (u_pointer - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.08 + u_speed * 0.28);
  vec2 q = (p + pointer * 0.12) * (2.4 * u_scale);
  vec2 n = floor(q);
  vec2 f = fract(q);
  float md = 8.0;
  float md2 = 8.0;
  vec2 mg = vec2(0.0);
  vec2 mo = vec2(0.5);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(hash21(n + g), hash21(n + g + 19.7));
      o = 0.16 + 0.68 * o;
      o += 0.06 * vec2(sin(t + o.x * 6.2), cos(t * 0.85 + o.y * 6.2));
      o += (u_warp - 0.55) * 0.1 * (o - 0.5);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) { md2 = md; md = d; mg = n + g; mo = o; }
      else if (d < md2) { md2 = d; }
    }
  }
  float dist = sqrt(md);
  float edge = sqrt(md2) - dist;
  float facet = hash21(mg);
  float facet2 = hash21(mg + 7.3);
  vec3 nrm = normalize(vec3((mo.x - 0.5) * 1.35, (mo.y - 0.5) * 1.35, 0.58 + facet2 * 0.42));
  vec3 light = normalize(vec3(pointer.x * 1.5, pointer.y * 1.15, 0.78));
  float diff = clamp(dot(nrm, light), 0.0, 1.0);
  float spec = pow(clamp(dot(reflect(-light, nrm), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 22.0 + 28.0 * u_glow);
  float rim = 1.0 - smoothstep(0.0, 0.055, edge);
  float crack = 1.0 - smoothstep(0.0, 0.018, edge);
  vec3 gem = mix(u_color0, u_color1, 0.22 + 0.62 * facet);
  gem = mix(gem, u_color1 * 1.15, facet2 * 0.22);
  gem *= 0.38 + 0.62 * diff;
  gem += u_color2 * spec * (0.35 + u_glow * 0.7);
  gem += u_color2 * rim * (0.28 + u_glow * 0.55);
  gem += u_color2 * crack * 0.35;
  gem += u_color1 * exp(-dist * dist * 9.0) * 0.08;
  gem += grain(uv, u_grain);
  float vignette = clamp(1.08 - length(p) * 0.24, 0.56, 1.0);
  gl_FragColor = vec4(cap(gem * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'amethyst-facets',
  name: 'Amethyst facets',
  group: 'Crystals and voronoi',
  tags: ['crystal', 'voronoi', 'gem', 'pointer'],
  stillTime: 6.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.28 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 2.2, step: 0.05, default: 1.25 },
    { key: 'warp', label: 'Facet jitter', type: 'range', min: 0.15, max: 1.2, step: 0.05, default: 0.62 },
    { key: 'glow', label: 'Glint', type: 'range', min: 0, max: 1, step: 0.05, default: 0.7 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.22, step: 0.01, default: 0.04 },
    { key: 'deep', label: 'Deep', type: 'color', default: '#16081f' },
    { key: 'facet', label: 'Facet', type: 'color', default: '#7a4aa8' },
    { key: 'glint', label: 'Glint', type: 'color', default: '#f0d8ff' },
  ],
  variations: [
    { id: 'royal-cut', name: 'Royal cut', values: { deep: '#12061c', facet: '#6d3d9a', glint: '#f4e4ff', glow: 0.78 } },
    { id: 'rose-quartz-cut', name: 'Rose quartz cut', values: { deep: '#1c1016', facet: '#b06a86', glint: '#ffe0ea', warp: 0.5 } },
    { id: 'midnight-geode', name: 'Midnight geode', values: { deep: '#07060f', facet: '#3d4f8a', glint: '#c8dcff', scale: 1.5, grain: 0.03 } },
  ],
  fallback: 'radial-gradient(ellipse at 72% 22%, #f0d8ff, transparent 28%), radial-gradient(ellipse at 28% 70%, #7a4aa8, transparent 52%), linear-gradient(155deg, #16081f, #7a4aa8)',
  colors: ['deep', 'facet', 'glint'],
  fragment,
});
