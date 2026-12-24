import { fragmentSource } from '../glsl.js?v=110a354';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.14 + u_speed * 0.42);
  float wave = fbm(vec2(uv.x * 4.2 * u_scale, uv.y * 2.6 - t * 0.42));
  float wave2 = fbm(vec2(uv.x * 7.4 * u_scale + 2.1, uv.y * 3.4 - t * 0.58));
  float heatMask = smoothstep(0.08, 0.28, uv.y) * smoothstep(0.72, 0.32, uv.y);
  float ripple = sin(uv.x * 26.0 + wave * 8.0 + t * 1.7) * 0.028 * u_shimmer * heatMask;
  ripple += sin(uv.y * 18.0 - t * 1.2 + wave2 * 5.0) * 0.016 * u_shimmer * heatMask;
  ripple += (wave - 0.5) * 0.03 * u_shimmer * heatMask;
  vec2 q = uv + vec2(ripple * 1.8, ripple);
  vec3 dusk = mix(u_color0, u_color0 + vec3(0.06, 0.035, 0.018), q.y);
  float persp = mix(0.58, 1.38, 1.0 - q.y);
  float wobble = 0.035 * u_shimmer * sin(q.x * 18.0 * u_scale + t * 1.4 + wave * 3.0);
  float lane = (q.y - 0.27) * persp + wobble;
  float track = smoothstep(0.16, 0.02, abs(lane));
  float rim = smoothstep(0.2, 0.12, abs(lane)) * smoothstep(0.08, 0.15, abs(lane));
  float clay = smoothstep(0.54, 0.12, q.y) * (0.34 + 0.22 * fbm(vec2(q.x * 5.0 * persp, q.y * 3.8)));
  vec3 color = mix(dusk, u_color1, track * 0.82 + clay * 0.48);
  color += u_color2 * rim * 0.16 * u_shimmer;
  float exhaust = fbm(vec2(q.x * 2.8 + t * 0.14, q.y * 3.2 - t * 0.22));
  float plume = smoothstep(0.38, 0.74, exhaust) * smoothstep(0.66, 0.18, q.y);
  color = mix(color, u_color2 * 0.58 + u_color1 * 0.28, plume * u_haze * 0.48);
  float columns = pow(0.5 + 0.5 * sin(uv.x * 22.0 * u_scale + wave * 6.0 + t), 4.0);
  color += u_color2 * columns * heatMask * 0.1 * u_shimmer;
  color += u_color2 * abs(ripple) * 6.0;
  color += u_color2 * exp(-length((q - vec2(0.74, 0.8)) * vec2(1.4, 1.0)) * 3.0) * 0.16;
  color += grain(uv, u_grain);
  float vignette = clamp(1.06 - length(p) * 0.24, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'speedway-heat-haze',
  name: 'Speedway heat haze',
  group: 'Speedway',
  tags: ['speedway', 'heat', 'haze', 'clay'],
  stillTime: 5.8,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.34 },
    { key: 'scale', label: 'Scale', type: 'range', min: 0.7, max: 1.9, step: 0.05, default: 1.05 },
    { key: 'shimmer', label: 'Shimmer', type: 'range', min: 0, max: 1, step: 0.05, default: 0.66 },
    { key: 'haze', label: 'Exhaust', type: 'range', min: 0, max: 1, step: 0.05, default: 0.52 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.22, step: 0.01, default: 0.05 },
    { key: 'dusk', label: 'Dusk', type: 'color', default: '#1a1410' },
    { key: 'clay', label: 'Clay', type: 'color', default: '#8a4a28' },
    { key: 'heat', label: 'Heat', type: 'color', default: '#e8c090' },
  ],
  variations: [
    { id: 'summer-meeting', name: 'Summer meeting', values: { dusk: '#1a1410', clay: '#8a4a28', heat: '#e8c090', shimmer: 0.7 } },
    { id: 'late-arvo', name: 'Late arvo', values: { dusk: '#201610', clay: '#a05830', heat: '#f0d0a0', haze: 0.56 } },
    { id: 'night-exhaust', name: 'Night exhaust', values: { dusk: '#0c0a0c', clay: '#6a3820', heat: '#d8b078', shimmer: 0.5, grain: 0.04 } },
  ],
  fallback: 'radial-gradient(ellipse at 70% 22%, #e8c090, transparent 32%), linear-gradient(180deg, #1a1410 0%, #1a1410 52%, #8a4a28 100%)',
  colors: ['dusk', 'clay', 'heat'],
  fragment,
});
