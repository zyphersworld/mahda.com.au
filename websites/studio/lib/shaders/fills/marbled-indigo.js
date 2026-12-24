import { fragmentSource } from '../glsl.js?v=9c3b0e2';

const fragment = fragmentSource(`
vec2 swirl(vec2 p, vec2 centre, float amount){
  vec2 d = p - centre;
  float r = length(d);
  float a = atan(d.y, d.x) + amount * exp(-r * 2.4);
  return centre + vec2(cos(a), sin(a)) * r;
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0) * u_scale;
  float t = u_time * (0.06 + u_speed * 0.22);
  vec2 q = p;
  q.x += sin(q.y * 11.0 + t * 0.4) * (0.045 + u_warp * 0.07);
  q.x += sin(q.y * 23.0 - t * 0.25) * u_warp * 0.018;
  q = swirl(q, vec2(-0.18 + 0.04 * sin(t * 0.3), 0.08), 1.15 + u_warp * 0.7);
  q = swirl(q, vec2(0.26, -0.14 + 0.03 * cos(t * 0.27)), -0.95 - u_warp * 0.55);
  float n = fbm(q * 1.4 + vec2(t * 0.03, -t * 0.02));
  float bands = 0.5 + 0.5 * sin(q.y * 8.4 + n * u_warp * 2.4 + t * 0.15);
  float fine = 0.5 + 0.5 * sin(q.y * 18.0 - n * 1.6 + q.x * 1.2);
  float vein = smoothstep(0.42, 0.5, bands) * smoothstep(0.62, 0.5, bands);
  float film = smoothstep(0.55, 0.92, fine) * 0.35;
  vec3 color = mix(u_color0, u_color1, bands * 0.72 + n * 0.18);
  color = mix(color, u_color2, vein * (0.45 + u_glow * 0.4) + film * 0.22);
  color += u_color2 * vein * u_glow * 0.2;
  color += grain(uv, u_grain);
  float vignette = clamp(1.05 - length(p) * 0.2, 0.58, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'marbled-indigo',
  name: 'Marbled indigo',
  group: 'Fluid and ink',
  tags: ['ink', 'marble', 'indigo', 'swirl'],
  stillTime: 6.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.0, step: 0.05, default: 0.28 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.1, step: 0.05, default: 1.1 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.12, max: 1.35, step: 0.05, default: 0.7 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.22, step: 0.01, default: 0.05 },
    { key: 'indigo', label: 'Indigo', type: 'color', default: '#0c1630' },
    { key: 'band', label: 'Band', type: 'color', default: '#2f4d86' },
    { key: 'vein', label: 'Vein', type: 'color', default: '#d2c09a' },
  ],
  variations: [
    { id: 'night-vat', name: 'Night vat', values: { indigo: '#08101f', band: '#243e72', vein: '#c4b48a', warp: 0.78 } },
    { id: 'porcelain-comb', name: 'Porcelain comb', values: { indigo: '#12203a', band: '#4a6aa0', vein: '#efe4cc', glow: 0.58, grain: 0.04 } },
    { id: 'copper-size', name: 'Copper size', values: { indigo: '#14101c', band: '#5a3a58', vein: '#d4a070', warp: 0.62, speed: 0.22 } },
  ],
  fallback: 'repeating-linear-gradient(168deg, #0c1630 0 18px, #2f4d86 22px, #0c1630 28px), radial-gradient(ellipse at 70% 30%, #d2c09a, transparent 36%)',
  colors: ['indigo', 'band', 'vein'],
  fragment,
});
