import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
float caustic(vec2 p, float t){
  vec2 w = vec2(
    sin(p.y * 3.1 + t * 0.38) + 0.45 * sin(p.x * 2.2 - t * 0.2),
    cos(p.x * 2.7 - t * 0.31) + 0.4 * cos(p.y * 2.4 + t * 0.18)
  );
  vec2 r = p + w * (0.22 + u_warp * 0.16);
  float a = abs(sin(r.x * 7.4 + t) + sin(r.y * 6.6 - t * 0.84));
  float b = abs(sin((r.x + r.y) * 5.3 - t * 0.52) + sin((r.x - r.y) * 4.8 + t * 0.4));
  float v = 1.0 - min(a, b) * 0.5;
  return pow(smoothstep(0.42, 0.98, v), 3.4);
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0) * u_scale;
  float t = u_time * (0.1 + u_speed * 0.36);
  vec2 q = p + vec2(fbm(p * 0.7 + t * 0.04), fbm(p * 0.7 + 2.2 - t * 0.03)) * u_warp * 0.18;
  float web = caustic(q * 1.2, t);
  float web2 = caustic(q * 1.7 + 1.9, t * 0.9);
  float light = web * 0.78 + web2 * 0.38;
  float depth = smoothstep(0.0, 1.0, uv.y);
  vec3 color = mix(u_color0, u_color1, 0.28 + depth * 0.46);
  color += u_color2 * light * (0.42 + u_glow * 0.48);
  float shaft = exp(-abs(uv.x - 0.58 - 0.04 * sin(t * 0.3)) * 3.6) * smoothstep(0.05, 0.95, uv.y);
  color += u_color2 * shaft * 0.1 * u_glow;
  float shimmer = sin(uv.x * 28.0 + t * 1.4) * u_shimmer * 0.03 * light;
  color += u_color2 * shimmer;
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.22, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'southern-ocean-caustics',
  name: 'Southern ocean caustics',
  group: 'Water and caustics',
  tags: ['ocean', 'caustic', 'water', 'light'],
  stillTime: 7.2,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.15, step: 0.05, default: 0.38 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.1, step: 0.05, default: 1.1 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.3, step: 0.05, default: 0.6 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.64 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
    { key: 'deep', label: 'Deep', type: 'color', default: '#041820' },
    { key: 'water', label: 'Water', type: 'color', default: '#0e4a58' },
    { key: 'sun', label: 'Sun', type: 'color', default: '#c8e8e0' },
  ],
  variations: [
    { id: 'noon-shelf', name: 'Noon shelf', values: { deep: '#052028', water: '#146070', sun: '#d4f0e8', glow: 0.72 } },
    { id: 'kelp-shade', name: 'Kelp shade', values: { deep: '#03141a', water: '#0c3c44', sun: '#8ec8b8', shimmer: 0.28, speed: 0.3 } },
    { id: 'late-sun', name: 'Late sun', values: { deep: '#061820', water: '#1a5460', sun: '#e0d8b8', glow: 0.7, warp: 0.7 } },
  ],
  fallback: 'radial-gradient(ellipse at 58% 18%, #c8e8e0, transparent 28%), linear-gradient(180deg, #0e4a58, #041820)',
  colors: ['deep', 'water', 'sun'],
  fragment,
});
