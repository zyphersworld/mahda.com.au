import { fragmentSource } from '../glsl.js?v=9546a95';

const fragment = fragmentSource(`
void main(){
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 pointer = u_pointer - 0.5;
  float t = u_time * (0.18 + u_speed * 0.55);
  vec3 night = mix(u_color0 * 0.75, u_color0 + vec3(0.03, 0.02, 0.015), uv.y);
  float persp = mix(0.6, 1.4, 1.0 - uv.y);
  float lane = (uv.y - 0.24) * persp;
  float track = smoothstep(0.16, 0.02, abs(lane));
  float clay = smoothstep(0.5, 0.1, uv.y) * (0.3 + 0.22 * fbm(vec2(uv.x * 5.5 * persp, uv.y * 4.2)));
  vec3 color = mix(night, u_color1, track * 0.78 + clay * 0.42);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 lamp = vec2(0.22 + fi * 0.28 + pointer.x * 0.02, 0.82);
    vec2 d = (uv - lamp) * vec2(u_resolution.x / u_resolution.y, 1.0);
    float dist = length(d);
    color += u_color2 * (exp(-dist * dist * 140.0) * 0.85 + exp(-dist * 9.5) * 0.22 * u_glow);
  }
  float spray = 0.0;
  float grit = 0.0;
  for (int k = 0; k < 22; k++) {
    float fk = float(k);
    float seed = hash21(vec2(fk, 2.7));
    float seed2 = hash21(vec2(fk, 8.1));
    float seed3 = hash21(vec2(fk, 13.4));
    float launch = 0.1 + seed * 0.34;
    float age = fract(t * (0.3 + seed * 0.24) + seed2);
    float reach = (0.28 + seed2 * 0.34) * u_scale;
    float x = launch + age * reach + (seed3 - 0.5) * 0.05;
    float y = 0.22 + age * (0.34 + seed * 0.26) - age * age * (0.62 + seed2 * 0.3);
    y += (seed3 - 0.5) * 0.04 * age;
    vec2 d = (uv - vec2(x, y)) * vec2(u_resolution.x / u_resolution.y, 1.0);
    float size = 780.0 + seed * 520.0;
    float particle = exp(-dot(d, d) * size) * (1.0 - age * 0.55);
    spray += particle * (0.55 + 0.45 * seed3);
    grit += particle * particle;
    float streak = exp(-abs(d.y) * 90.0) * exp(-abs(d.x) * 28.0) * (1.0 - age) * 0.18;
    spray += streak;
  }
  float lit = 0.5 + 0.5 * u_glow;
  color += mix(u_color1, u_color2, 0.22) * spray * 0.95 * lit;
  color += u_color2 * grit * 0.35 * u_glow;
  float dust = fbm(vec2(uv.x * 3.4 + t * 0.12, uv.y * 2.6 - t * 0.05));
  float cloud = smoothstep(0.4, 0.76, dust) * smoothstep(0.58, 0.16, uv.y);
  color = mix(color, u_color1 * 0.68 + u_color2 * 0.12, cloud * u_haze * 0.3);
  color += grain(uv, u_grain);
  float vignette = clamp(1.07 - length(p) * 0.26, 0.54, 1.0);
  gl_FragColor = vec4(cap(color * vignette), 1.0);
}
`);

export const FILL = Object.freeze({
  id: 'speedway-dirt-spray',
  name: 'Speedway dirt spray',
  group: 'Speedway',
  tags: ['speedway', 'clay', 'spray', 'night'],
  stillTime: 4.9,
  params: [
    { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 1.2, step: 0.05, default: 0.4 },
    { key: 'scale', label: 'Roost reach', type: 'range', min: 0.7, max: 1.8, step: 0.05, default: 1.15 },
    { key: 'haze', label: 'Dust', type: 'range', min: 0, max: 1, step: 0.05, default: 0.54 },
    { key: 'glow', label: 'Floodlights', type: 'range', min: 0, max: 1, step: 0.05, default: 0.7 },
    { key: 'grain', label: 'Grain', type: 'range', min: 0, max: 0.24, step: 0.01, default: 0.06 },
    { key: 'night', label: 'Night', type: 'color', default: '#0c0a08' },
    { key: 'clay', label: 'Clay', type: 'color', default: '#a05a32' },
    { key: 'lamp', label: 'Lamp', type: 'color', default: '#ffd089' },
  ],
  variations: [
    { id: 'opening-heat', name: 'Opening heat', values: { night: '#0a0807', clay: '#a05a32', lamp: '#ffd089', glow: 0.74 } },
    { id: 'wet-clay', name: 'Wet clay', values: { night: '#0c0c10', clay: '#6a4030', lamp: '#e8d0a8', haze: 0.6 } },
    { id: 'final-roost', name: 'Final roost', values: { night: '#070605', clay: '#b86a38', lamp: '#ffe6b0', scale: 1.3, grain: 0.05 } },
  ],
  fallback: 'radial-gradient(ellipse at 42% 38%, #a05a32, transparent 28%), radial-gradient(circle at 22% 18%, #ffd089, transparent 14%), radial-gradient(circle at 50% 16%, #ffd089, transparent 14%), linear-gradient(180deg, #0c0a08 0%, #0c0a08 55%, #a05a32 100%)',
  colors: ['night', 'clay', 'lamp'],
  fragment,
});
