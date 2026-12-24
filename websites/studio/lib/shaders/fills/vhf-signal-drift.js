import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * (0.1 + u_speed * 0.28);
  float drift = 0.018 * u_shimmer * sin(uv.y * 11.0 + t * 0.7);
  vec2 q = uv + vec2(drift, 0.0);
  float snow = hash21(floor(q * u_resolution * 0.72) + floor(t * 10.0));
  float fine = hash21(q * u_resolution * 1.15 + t * 4.0);
  vec3 color = mix(u_color0, u_color0 + vec3(0.04, 0.045, 0.05), q.y);
  color += (snow - 0.42) * (0.1 + u_grain * 0.55);
  color += (fine - 0.5) * (0.06 + u_grain * 0.7);
  float barY = fract(q.y * 1.05 - t * 0.07);
  float tracking = smoothstep(0.0, 0.03, barY) * smoothstep(0.2, 0.1, barY);
  float tear = smoothstep(0.018, 0.0, abs(barY - 0.13));
  color = mix(color, u_color1, tracking * (0.38 + u_haze * 0.32));
  color.r += tracking * 0.08 * u_shimmer;
  color.b -= tracking * 0.06 * u_shimmer;
  color += u_color2 * tear * 0.28 * u_haze;
  float chromaBand = exp(-abs(q.y - 0.58 - 0.05 * sin(t * 0.35)) * 14.0);
  color.r = mix(color.r, u_color2.r, chromaBand * 0.18 * u_shimmer);
  color.b = mix(color.b, u_color1.b, chromaBand * 0.16 * u_shimmer);
  float hum = 0.5 + 0.5 * sin(q.y * 86.0 + t * 0.3);
  color += u_color1 * hum * 0.03;
  float vignette = clamp(1.06 - length(p) * 0.24, 0.56, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'vhf-signal-drift',
  name: 'VHF signal drift',
  group: 'Retro broadcast',
  tags: ['vhf', 'broadcast', 'static', 'analog'],
  stillTime: 7.3,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.1, step: 0.05, default: 0.3 },
    { key: 'haze', label: 'Tracking', type: 'range', min: 0, max: 1, step: 0.05, default: 0.56 },
    { key: 'shimmer', label: 'Chroma drift', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
    { key: 'grain', label: 'Snow', type: 'range', min: 0, max: 0.26, step: 0.01, default: 0.12 },
    { key: 'night', label: 'Night', type: 'color', default: '#0c1014' },
    { key: 'bar', label: 'Bar', type: 'color', default: '#c8d0d8' },
    { key: 'chroma', label: 'Chroma', type: 'color', default: '#6aa0c8' },
  ],
  variations: [
    { id: 'weak-carrier', name: 'Weak carrier', values: { night: '#0a0d12', bar: '#d0d6dc', chroma: '#7aa8cc', haze: 0.62 } },
    { id: 'late-uhf', name: 'Late UHF', values: { night: '#100e12', bar: '#c8b8c0', chroma: '#c87890', shimmer: 0.56 } },
    { id: 'coastal-relay', name: 'Coastal relay', values: { night: '#081014', bar: '#b8d0d4', chroma: '#5aa0a8', grain: 0.09, speed: 0.24 } },
  ],
  fallback: 'linear-gradient(180deg, #0c1014 0%, #0c1014 42%, #c8d0d8 48%, #6aa0c8 52%, #0c1014 62%, #0c1014 100%)',
  colors: ['night', 'bar', 'chroma'],
  fragment,
});
