import { fragmentSource } from '../glsl.js?v=b117825';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.03 + u_speed * 0.1);
  vec2 q = p * u_scale;
  float pulp = fbm(q * 7.2 + vec2(t * 0.02, -t * 0.015));
  float laid = 0.5 + 0.5 * sin(q.y * 68.0 + pulp * 2.8);
  float chain = 0.5 + 0.5 * sin(q.x * 14.0 + 1.7);
  float tooth = pulp * 0.72 + laid * 0.2 + chain * 0.08;
  vec3 paper = mix(u_color0, u_color1, 0.38 + 0.34 * tooth);
  paper += (tooth - 0.5) * 0.08;
  vec2 fleckUv = q * 34.0;
  vec2 fleckCell = floor(fleckUv);
  vec2 fleckLocal = fract(fleckUv) - 0.5;
  float fleck = step(0.955, hash21(fleckCell)) * exp(-dot(fleckLocal, fleckLocal) * 22.0);
  float fibre = step(0.97, hash21(fleckCell + 9.2)) * exp(-abs(fleckLocal.y) * 26.0) * exp(-abs(fleckLocal.x) * 3.2);
  float hair = step(0.982, hash21(fleckCell + 4.4)) * exp(-abs(fleckLocal.x) * 28.0) * exp(-abs(fleckLocal.y) * 2.6);
  paper = mix(paper, u_color2, fleck * 0.62 + fibre * 0.34 + hair * 0.28);
  float deckle = smoothstep(0.4, 0.5, abs(uv.x - 0.5)) + smoothstep(0.4, 0.5, abs(uv.y - 0.5));
  float edgeNoise = fbm(uv * 9.0 + 3.1);
  paper = mix(paper, u_color1 * 0.78, deckle * (0.14 + 0.12 * edgeNoise) * u_haze);
  paper += grain(uv, u_grain);
  float vignette = clamp(1.04 - length(p) * (0.16 + u_haze * 0.18), 0.6, 1.0);
  gl_FragColor = vec4(cap(paper * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'deckle-rag-paper',
  name: 'Deckle rag paper',
  group: 'Woven and paper',
  tags: ['paper', 'cotton', 'fibre', 'editorial'],
  stillTime: 3.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 0.7, step: 0.05, default: 0.12 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 1.8, step: 0.05, default: 1.0 },
    { key: 'haze', label: 'Vignette', type: 'range', min: 0, max: 1, step: 0.05, default: 0.42 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.24, step: 0.01, default: 0.08 },
    { key: 'paper', label: 'Paper', type: 'color', default: '#6a5a46' },
    { key: 'fibre', label: 'Fibre', type: 'color', default: '#b89a72' },
    { key: 'fleck', label: 'Fleck', type: 'color', default: '#e0c49a' },
  ],
  variations: [
    { id: 'warm-cotton', name: 'Warm cotton', values: { paper: '#73624c', fibre: '#c4a67c', fleck: '#ead0a4', grain: 0.09 } },
    { id: 'cool-rag', name: 'Cool rag', values: { paper: '#4a4e50', fibre: '#8a9088', fleck: '#c8c2b0', haze: 0.38 } },
    { id: 'night-folio', name: 'Night folio', values: { paper: '#3a3228', fibre: '#7a6850', fleck: '#c4a070', haze: 0.56, grain: 0.06 } },
  ],
  fallback: 'radial-gradient(ellipse at 50% 48%, #b89a72, transparent 62%), radial-gradient(circle at 22% 30%, #e0c49a, transparent 8%), linear-gradient(165deg, #6a5a46, #4a3e30)',
  colors: ['paper', 'fibre', 'fleck'],
  fragment,
});
