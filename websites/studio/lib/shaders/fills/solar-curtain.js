import { fragmentSource } from '../glsl.js?v=110a354';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.08 + u_speed * 0.3);
  float scroll = (u_scroll - 0.5) * 0.34;
  vec3 sky = mix(u_color0 * 0.72, u_color0 + vec3(0.08, 0.04, 0.03), uv.y + scroll * 0.2);
  vec3 color = sky;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float x = uv.x + scroll * (0.12 + fi * 0.05);
    float n = fbm(vec2(x * u_scale * 1.6 + t * 0.05, uv.y * 1.8 + fi));
    float centre = 0.18 + fi * 0.2 + 0.04 * sin(t * 0.35 + fi);
    float shaft = exp(-abs(x - centre - (n - 0.5) * u_warp * 0.16) / (0.045 + fi * 0.01));
    float veil = exp(-abs(x - centre) / (0.16 + fi * 0.03));
    float fall = smoothstep(0.02, 0.28, uv.y) * smoothstep(1.05, 0.42, uv.y);
    vec3 tint = mix(u_color1, u_color2, fi / 3.0);
    color += tint * (shaft * (0.34 + u_glow * 0.4) + veil * 0.14) * fall;
  }
  float bloom = exp(-length((uv - vec2(0.62, 0.88 + scroll * 0.1)) * vec2(1.3, 1.0)) * 3.4);
  color += mix(u_color1, u_color2, 0.4) * bloom * (0.22 + u_glow * 0.28);
  float haze = fbm(vec2(uv.x * 2.0 + t * 0.03, uv.y * 1.4));
  color = mix(color, u_color1 * 0.45 + u_color0, haze * u_haze * 0.22);
  color += grain(uv, u_grain);
  float vignette = clamp(1.08 - length(p) * 0.24, 0.55, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'solar-curtain',
  name: 'Solar curtain',
  group: 'Aurora and light',
  tags: ['solar', 'light', 'curtain', 'scroll'],
  stillTime: 7.6,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.3 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.0, step: 0.05, default: 1.0 },
    { key: 'warp', label: 'Warp', type: 'range', min: 0.1, max: 1.3, step: 0.05, default: 0.64 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.66 },
    { key: 'haze', label: 'Haze', type: 'range', min: 0, max: 1, step: 0.05, default: 0.42 },
    { key: 'dusk', label: 'Dusk', type: 'color', default: '#1a1014' },
    { key: 'gold', label: 'Gold', type: 'color', default: '#e0a85a' },
    { key: 'rose', label: 'Rose', type: 'color', default: '#d47878' },
  ],
  variations: [
    { id: 'harbour-sunset', name: 'Harbour sunset', values: { dusk: '#1c1210', gold: '#e8b468', rose: '#d4846a', glow: 0.72, haze: 0.5 } },
    { id: 'rose-afterglow', name: 'Rose afterglow', values: { dusk: '#1a0e16', gold: '#e0a070', rose: '#e09098', warp: 0.78, glow: 0.7 } },
    { id: 'late-amber', name: 'Late amber', values: { dusk: '#120c0a', gold: '#d4924a', rose: '#b86858', haze: 0.34, speed: 0.24 } },
  ],
  fallback: 'radial-gradient(ellipse at 62% 12%, #e0a85a, transparent 42%), radial-gradient(ellipse at 28% 70%, #d47878, transparent 50%), linear-gradient(180deg, #1a1014, #2a1814)',
  colors: ['dusk', 'gold', 'rose'],
  fragment,
});
