import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.08 + u_speed * 0.22);
  vec2 crt = uv * 2.0 - 1.0;
  crt *= 1.0 + 0.09 * dot(crt, crt);
  vec2 suv = crt * 0.5 + 0.5;
  float bezel = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
  float field = fbm(suv * vec2(2.6, 1.8) * u_scale + vec2(t * 0.035, 0.0));
  float bars = 0.5 + 0.5 * sin(suv.x * 18.0 * u_scale + field * 2.0);
  float picture = 0.34 + 0.38 * field + 0.1 * bars;
  picture += 0.08 * exp(-length((suv - vec2(0.5, 0.52)) * vec2(1.3, 1.0)) * 3.4);
  float scan = 0.62 + 0.38 * pow(0.5 + 0.5 * sin(suv.y * u_resolution.y * 1.55), 1.4);
  float slot = 0.78 + 0.22 * sin(suv.x * u_resolution.x * 2.4);
  float chroma = 0.01 + 0.012 * u_shimmer;
  float fieldR = fbm((suv + vec2(chroma, 0.0)) * vec2(2.6, 1.8) * u_scale);
  float fieldB = fbm((suv - vec2(chroma, 0.0)) * vec2(2.6, 1.8) * u_scale);
  vec3 phosphor = mix(u_color0, u_color1, picture);
  phosphor.r = mix(phosphor.r, mix(u_color0.r, u_color2.r, 0.35 + 0.4 * fieldR), 0.32);
  phosphor.b = mix(phosphor.b, mix(u_color0.b, u_color2.b, 0.35 + 0.4 * fieldB), 0.32);
  phosphor *= scan * slot;
  float bloom = exp(-2.6 * length((suv - 0.5) * vec2(1.15, 1.0))) * u_glow;
  phosphor += u_color2 * bloom * 0.28;
  phosphor += u_color2 * 0.035 * u_shimmer * sin(suv.y * 14.0 - t);
  phosphor += grain(suv, u_grain);
  float mask = smoothstep(1.12, 0.78, length(crt));
  vec3 color = mix(u_color0 * 0.25, phosphor, bezel * mask);
  float vignette = clamp(1.02 - length(p) * 0.18, 0.58, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'crt-phosphor-scan',
  name: 'CRT phosphor scan',
  group: 'Retro broadcast',
  tags: ['crt', 'scanlines', 'phosphor', 'broadcast'],
  stillTime: 6.2,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.26 },
    { key: 'scale', label: 'Picture scale', type: 'range', min: 0.7, max: 1.8, step: 0.05, default: 1.0 },
    { key: 'glow', label: 'Bloom', type: 'range', min: 0, max: 1, step: 0.05, default: 0.58 },
    { key: 'shimmer', label: 'Scan', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.22, step: 0.01, default: 0.06 },
    { key: 'tube', label: 'Tube', type: 'color', default: '#07100a' },
    { key: 'phosphor', label: 'Phosphor', type: 'color', default: '#2f8a48' },
    { key: 'bloom', label: 'Bloom', type: 'color', default: '#b6ffc4' },
  ],
  variations: [
    { id: 'green-monitor', name: 'Green monitor', values: { tube: '#050c08', phosphor: '#2a8244', bloom: '#b6ffc4', glow: 0.64 } },
    { id: 'amber-terminal', name: 'Amber terminal', values: { tube: '#100c06', phosphor: '#a86a20', bloom: '#ffd089', shimmer: 0.42 } },
    { id: 'late-night-set', name: 'Late night set', values: { tube: '#08080e', phosphor: '#4a5a90', bloom: '#d0dcff', grain: 0.05, speed: 0.2 } },
  ],
  fallback: 'repeating-linear-gradient(180deg, #07100a 0 3px, #2f8a48 3px 4px), radial-gradient(ellipse at 50% 48%, #b6ffc4, transparent 42%), linear-gradient(180deg, #07100a, #0c1810)',
  colors: ['tube', 'phosphor', 'bloom'],
  fragment,
});
