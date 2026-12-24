import { fragmentSource } from '../glsl.js?v=0d6d0db';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.07 + u_speed * 0.24);
  float scroll = (u_scroll - 0.5) * 0.22;
  float horizon = 0.48 + scroll * 0.16;
  float swell = 0.018 * sin(uv.x * 7.5 * u_scale + t) + 0.01 * sin(uv.x * 15.0 - t * 0.65);
  swell += 0.006 * sin(uv.x * 28.0 + t * 0.4) * u_shimmer;
  float waterLine = horizon + swell;
  float skyMask = smoothstep(waterLine - 0.012, waterLine + 0.03, uv.y);
  vec3 sky = mix(u_color0 * 0.85, mix(u_color0, u_color2, 0.28), uv.y);
  sky += u_color2 * exp(-length((uv - vec2(0.72, horizon + 0.16)) * vec2(1.5, 2.0)) * 3.0) * 0.34 * u_glow;
  float hazeSky = fbm(vec2(uv.x * 1.8 + t * 0.02, uv.y * 1.2));
  sky = mix(sky, u_color2 * 0.35 + u_color0, hazeSky * u_haze * 0.2);
  float depth = smoothstep(waterLine, waterLine - 0.42, uv.y);
  vec3 water = mix(u_color1 * 0.55, u_color1, depth);
  float fresnel = pow(1.0 - clamp((waterLine - uv.y) * 2.4, 0.0, 1.0), 1.6);
  water = mix(water, sky * 0.7 + u_color1 * 0.3, fresnel * 0.35);
  float spec = exp(-abs(uv.y - waterLine + 0.03) * 34.0) * (0.4 + 0.3 * sin(uv.x * 16.0 + t * 0.45));
  spec += exp(-abs(uv.x - 0.7) * 7.0) * smoothstep(waterLine, waterLine - 0.32, uv.y) * 0.22;
  spec += exp(-abs(uv.y - (waterLine - 0.08 - swell * 1.4)) * 40.0) * 0.12;
  water += u_color2 * spec * (0.45 + u_glow * 0.45);
  float glitter = pow(max(0.0, sin(uv.x * 42.0 + swell * 30.0 + t)), 12.0) * u_shimmer * 0.18;
  water += u_color2 * glitter * (1.0 - skyMask);
  vec3 color = mix(water, sky, skyMask);
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.22, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'tidal-glass',
  name: 'Tidal glass',
  group: 'Water and caustics',
  tags: ['tide', 'harbour', 'dusk', 'scroll'],
  stillTime: 8.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.05, step: 0.05, default: 0.28 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.6, max: 2.0, step: 0.05, default: 1.0 },
    { key: 'glow', label: 'Glow', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.36 },
    { key: 'haze', label: 'Haze', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
    { key: 'dusk', label: 'Dusk', type: 'color', default: '#1a1420' },
    { key: 'water', label: 'Water', type: 'color', default: '#1a3a48' },
    { key: 'gleam', label: 'Gleam', type: 'color', default: '#e0b888' },
  ],
  variations: [
    { id: 'still-harbour', name: 'Still harbour', values: { dusk: '#16121c', water: '#183844', gleam: '#d8c4a0', haze: 0.46, speed: 0.22 } },
    { id: 'rose-tide', name: 'Rose tide', values: { dusk: '#20141a', water: '#2a3848', gleam: '#e0a090', glow: 0.68 } },
    { id: 'blue-hour', name: 'Blue hour', values: { dusk: '#10141c', water: '#163848', gleam: '#c8d0e0', shimmer: 0.42, haze: 0.34 } },
  ],
  fallback: 'linear-gradient(180deg, #1a1420 0%, #1a1420 44%, #e0b888 47%, #1a3a48 52%, #122830 100%)',
  colors: ['dusk', 'water', 'gleam'],
  fragment,
});
