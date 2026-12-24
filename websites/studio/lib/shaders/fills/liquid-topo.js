import { fragmentSource } from '../glsl.js?v=110a354';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0) * u_scale;
  float t = u_time * (0.07 + u_speed * 0.26);
  vec2 q = p;
  vec2 warp = vec2(
    fbm(q * 0.9 + vec2(t * 0.08, 0.2)),
    fbm(q * 0.9 + vec2(-0.3, t * 0.07) + 3.1)
  );
  q += (warp - 0.5) * (0.45 + u_warp * 0.7);
  float height = fbm(q * 1.35 + vec2(t * 0.03, -t * 0.025));
  float rings = abs(fract(height * 7.2) - 0.5);
  float line = smoothstep(0.09, 0.015, rings);
  float ribbon = smoothstep(0.22, 0.02, rings) * 0.35;
  vec3 color = mix(u_color0, u_color1, smoothstep(0.28, 0.78, height));
  color = mix(color, u_color2, line * (0.55 + u_glow * 0.35) + ribbon * 0.2);
  color += u_color2 * line * u_glow * 0.18;
  color += grain(uv, u_grain);
  float vignette = clamp(1.05 - length(p) * 0.2, 0.58, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'liquid-topo',
  name: 'Liquid topo',
  group: 'Domain-warped noise',
  tags: ['topo', 'contour', 'noise', 'flow'],
  stillTime: 8.4,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.3 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.1, step: 0.05, default: 1.08 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.15, max: 1.4, step: 0.05, default: 0.76 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.52 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.22, step: 0.01, default: 0.05 },
    { key: 'deep', label: 'Deep', type: 'color', default: '#0c1418' },
    { key: 'ridge', label: 'Ridge', type: 'color', default: '#2a4a52' },
    { key: 'line', label: 'Line', type: 'color', default: '#c4b48a' },
  ],
  variations: [
    { id: 'estuary-map', name: 'Estuary map', values: { deep: '#0a1618', ridge: '#245058', line: '#d0c4a0', warp: 0.82 } },
    { id: 'ink-contour', name: 'Ink contour', values: { deep: '#101014', ridge: '#2c3038', line: '#d8d0c0', glow: 0.44, grain: 0.04 } },
    { id: 'copper-ridge', name: 'Copper ridge', values: { deep: '#16100e', ridge: '#4a3428', line: '#d4a070', warp: 0.68, speed: 0.24 } },
  ],
  fallback: 'repeating-radial-gradient(ellipse at 62% 44%, #0c1418 0 14px, #2a4a52 22px, #0c1418 30px), linear-gradient(160deg, #0c1418, #2a4a52)',
  colors: ['deep', 'ridge', 'line'],
  fragment,
});
