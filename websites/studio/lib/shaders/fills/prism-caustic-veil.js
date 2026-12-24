import { fragmentSource } from '../glsl.js?v=b117825';

const fragment = fragmentSource(`
float beam(vec2 p, float angle, float width, float shift){
  float s = sin(angle);
  float c = cos(angle);
  float d = p.x * c + p.y * s + shift;
  return exp(-abs(d) / width);
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0) * u_scale;
  float t = u_time * (0.09 + u_speed * 0.32);
  float velvet = fbm(p * 1.6 + vec2(t * 0.02, -t * 0.015));
  vec3 color = mix(u_color0 * 0.78, u_color0 + vec3(0.04, 0.03, 0.05), velvet);
  float sweep = sin(t * 0.45) * 0.22;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float angle = 0.55 + fi * 0.38 + 0.08 * sin(t * 0.2 + fi);
    float width = 0.035 + fi * 0.012 + u_warp * 0.02;
    float shift = sweep + fi * 0.11 - 0.16;
    float core = beam(p, angle, width, shift);
    float halo = beam(p, angle, width * 3.4, shift);
    float chroma = 0.012 + u_shimmer * 0.02;
    float red = beam(p + vec2(chroma, 0.0), angle, width, shift);
    float blu = beam(p - vec2(chroma, chroma * 0.4), angle, width, shift);
    vec3 spectral = vec3(red, core, blu);
    vec3 tint = mix(u_color1, u_color2, fi / 2.0);
    color += tint * halo * 0.16 * u_glow;
    color += spectral * tint * core * (0.42 + u_glow * 0.38);
  }
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.22, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'prism-caustic-veil',
  name: 'Prism caustic veil',
  group: 'Aurora and light',
  tags: ['prism', 'caustic', 'light', 'velvet'],
  stillTime: 5.9,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.34 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.0, step: 0.05, default: 1.0 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.25, step: 0.05, default: 0.58 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.64 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.46 },
    { key: 'velvet', label: 'Velvet', type: 'color', default: '#120e18' },
    { key: 'beam', label: 'Beam', type: 'color', default: '#8fd0ea' },
    { key: 'spark', label: 'Spark', type: 'color', default: '#f0c8e0' },
  ],
  variations: [
    { id: 'gallery-dusk', name: 'Gallery dusk', values: { velvet: '#100c16', beam: '#9ad8f0', spark: '#f4d4ea', glow: 0.7 } },
    { id: 'rose-spectrum', name: 'Rose spectrum', values: { velvet: '#160e14', beam: '#e8a0c8', spark: '#f0d0a8', shimmer: 0.58, warp: 0.66 } },
    { id: 'cold-facet', name: 'Cold facet', values: { velvet: '#0c1016', beam: '#7ec8c0', spark: '#c8e0f0', glow: 0.56, speed: 0.26 } },
  ],
  fallback: 'linear-gradient(35deg, transparent 38%, #8fd0ea 42%, transparent 58%), linear-gradient(148deg, #120e18 18%, #f0c8e0 50%, #120e18 78%)',
  colors: ['velvet', 'beam', 'spark'],
  fragment,
});
