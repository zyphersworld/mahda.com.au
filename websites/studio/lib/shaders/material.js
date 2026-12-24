// Shader Material Lab: inert data + one bounded, decorative WebGL surface.
// No client shader source, network requests, markup interpolation, or eval.
import { listCatalog, getFill } from './catalog.js?v=9c3b0e2';
import { mountFill } from './engine.js?v=9c3b0e2';
import { cleanValues } from './format.js?v=9c3b0e2';

export { listFills, getFill, FILLS } from './catalog.js?v=9c3b0e2';
export { cleanValues, checkFill, checkParams } from './format.js?v=9c3b0e2';

export const PRESETS = Object.freeze({
  studio: { label: 'Studio paper', index: 0 },
  tide: { label: 'Tidal silk', index: 1 },
  aurora: { label: 'Aurora ribbons', index: 2 },
  signal: { label: 'Broadcast signal', index: 3 },
  prism: { label: 'Prismatic glass', index: 4 },
  contour: { label: 'Contour map', index: 5 },
  embers: { label: 'Floating lanterns', index: 6 },
  nebula: { label: 'Deep space mist', index: 7 },
  waveform: { label: 'Soundwave', index: 8 },
  sunburst: { label: 'Solar halo', index: 9 },
});
export const PALETTES = Object.freeze({
  ocean: [[0.025,0.075,0.13],[0.025,0.64,0.72],[0.29,0.47,0.98]],
  gold: [[0.12,0.07,0.045],[0.84,0.46,0.11],[0.94,0.74,0.36]],
  plum: [[0.105,0.045,0.14],[0.67,0.22,0.63],[0.40,0.52,0.96]],
  slate: [[0.055,0.075,0.095],[0.29,0.44,0.52],[0.38,0.56,0.54]],
});
export const DEFAULT_MATERIAL = Object.freeze({ version: 1, preset: 'studio', palette: 'slate', intensity: 0.55, speed: 0.5, motion: false });
const clamp = (value, fallback, min, max) => typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min,value)) : fallback;
export function normaliseMaterial(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) value = {};
  if (value.version !== undefined && value.version !== 1) throw new RangeError('Unsupported material version');
  return {
    version: 1,
    preset: typeof value.preset==='string' && Object.hasOwn(PRESETS,value.preset) ? value.preset : DEFAULT_MATERIAL.preset,
    palette: typeof value.palette==='string' && Object.hasOwn(PALETTES,value.palette) ? value.palette : DEFAULT_MATERIAL.palette,
    intensity: clamp(value.intensity,DEFAULT_MATERIAL.intensity,0,1),
    speed: clamp(value.speed,DEFAULT_MATERIAL.speed,0,1),
    motion: value.motion === true,
  };
}
export function bufferSize(cssWidth, cssHeight, devicePixelRatio = 1) {
  const w = Math.max(1,Math.min(100000,Number.isFinite(cssWidth) ? cssWidth : 1));
  const h = Math.max(1,Math.min(100000,Number.isFinite(cssHeight) ? cssHeight : 1));
  // 260k pixels at most; avoid retina fill cost and excessively long textures.
  const scale = Math.min(1.5,Math.max(1,Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1),
    960/w,960/h,Math.sqrt(260000/(w*h)));
  return [Math.max(1,Math.floor(w*scale)), Math.max(1,Math.floor(h*scale))];
}
export function shouldAnimate({motion, speed=1, reducedMotion, visible, inView, lowPower, supported}) {
  return motion === true && speed > 0 && !reducedMotion && visible && inView && !lowPower && supported;
}
const VERTEX = `
attribute vec2 a_position;
void main(){gl_Position=vec4(a_position,0.0,1.0);}
`;
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_intensity;
uniform int u_preset;
uniform vec3 u_base;
uniform vec3 u_mid;
uniform vec3 u_high;
float veil(float d,float width){return exp(-abs(d)/width);}
void main(){
 vec2 uv=gl_FragCoord.xy/u_resolution;
 vec2 p=(uv-.5)*vec2(min(4.,u_resolution.x/u_resolution.y),1.);
 float t=u_time;
 float glow=0.,accent=0.;
 if(u_preset==0){
  // Soft stationery, lower contrast, art directed from the corner.
  glow=0.30*exp(-3.0*length(p-vec2(.8+.12*sin(t*.4),.1+.08*cos(t*.25))));
  accent=0.09*(.5+.5*sin(100.0*p.y+30.0*p.x));
 } else if(u_preset==1){
  // A contoured silk waveform, like a slow ocean horizon.
  float ridge=p.y+.16*sin(p.x*3.0+t)+.05*cos(p.x*8.0-t*.7);
  glow=.65*veil(ridge-.02,.18)+.25*veil(ridge+.35,.09);
  accent=veil(ridge-.055,.017)*.50+veil(ridge+.21,.035)*.26;
 } else if(u_preset==2){
  float warp=.11*sin(4.0*p.x+t)+.06*cos(7.0*p.y-t*.6);
  float r=p.y-warp+.2*p.x;
  glow=.54*veil(r+.17,.17)+.44*veil(r-.23,.23);
  accent=.63*veil(r+.02,.025)+.24*veil(r-.28,.045);
 } else if(u_preset==3){
  // Diagonal luminous set pieces with broad bands; no hard flashing.
  float band=p.x*.48-p.y*.79+.13*sin(t*.65);
  glow=.62*veil(band-.18,.21)+.30*veil(band+.32,.15);
  accent=.55*veil(band-.05,.018)+.18*veil(band-.26,.028);
 } else if(u_preset==4){
  // Prismatic glass facets: three translucent intersecting planes.
  float a=p.y+.51*p.x+.12*sin(t*.55);
  float b=p.y-.82*p.x+.16*cos(t*.4);
  glow=.50*veil(a,.20)+.30*smoothstep(-.28,.30,b)*veil(a-.32,.34);
  accent=.42*veil(b-.12,.037)+.25*veil(a+.10,.021);
 } else if(u_preset==5){
  // Slow topographic contours. The pattern is coarser than pixel noise.
  vec2 q=p+vec2(.13*sin(t*.3),.12*cos(t*.6));
  float r=length(q*vec2(.70,1.1))+.06*sin(q.x*6.)*cos(q.y*5.);
  float ridge=sin(r*22.+t*.35);
  glow=.41*exp(-2.1*r)+.23*(.5+.5*ridge);
  accent=.38*smoothstep(.80,.98,ridge);
 } else if(u_preset==6){
  // Four drifting lanterns; no random noise, flicker or particles.
  for(int i=0;i<4;i++){
   float fi=float(i);
   vec2 center=vec2((fi-1.5)*.42+.12*sin(t*.4+fi*1.5),
     .14*sin(fi*2.2)+.19*cos(t*.35+fi*1.1));
   float distance=length(p-center);
   glow+=.16*exp(-9.0*distance);
   accent+=.07*exp(-25.0*distance);
  }
 } else if(u_preset==7){
  vec2 v=p+vec2(.22*sin(t*.3),.17*cos(t*.2));
  float haze=sin(v.x*4.+cos(v.y*3.5+t*.4))*cos(v.y*5.-t*.25);
  glow=.55*exp(-1.9*length(v-vec2(.48,.02)))*(.68+.32*haze);
  accent=.30*exp(-3.2*length(v+vec2(.42,.12)))*(.7+.3*sin(v.y*8.+v.x*3.));
 } else if(u_preset==8){
  // Stylised (not audio-reactive) undulating traces.
  float amp=.08+.07*exp(-p.x*p.x);
  float line=p.y-amp*sin(p.x*8.-t*.9)-.04*cos(p.x*13.+t*.55);
  glow=.60*veil(line,.13)+.14*veil(line+.18,.20);
  accent=.52*veil(line,.015)+.19*veil(line-.14,.028);
 } else {
  // A soft solar corona, with intentionally broad, slow rays.
  vec2 center=vec2(.38+.10*sin(t*.35),.06+.07*cos(t*.2));
  vec2 d=p-center;
  float r=length(d);
  float ray=sin(8.*atan(d.y,d.x+.0001)+t*.45);
  glow=.62*veil(r-.26,.15)+.16*exp(-1.8*r)*(.5+.5*ray);
  accent=.44*veil(r-.26,.024);
 }
 float vignette=clamp(1.-length(p)*.15,.65,1.);
 vec3 color=u_base+u_intensity*vignette*(u_mid*glow+u_high*accent);
 // Brightness ceiling, in addition to the DOM text scrim. Never render text here.
 gl_FragColor=vec4(min(color,vec3(.70)),1.);
}
`;
function createRenderer(canvas) {
  const gl = canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,
    powerPreference:'low-power',failIfMajorPerformanceCaveat:true});
  if (!gl) return null;
  const shaders = [];
  let program,buffer;
  function cleanup() {
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    for (const shader of shaders) gl.deleteShader(shader);
  }
  try {
    const compile = (type,source) => {
      const s=gl.createShader(type); if(!s) throw new Error('Shader allocation failed');
      shaders.push(s); gl.shaderSource(s,source); gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error('Shader compile failed');
      return s;
    };
    program=gl.createProgram();
    if(!program) throw new Error('Program allocation failed');
    gl.attachShader(program,compile(gl.VERTEX_SHADER,VERTEX));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,FRAGMENT));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error('Program link failed');
    gl.useProgram(program);
    buffer=gl.createBuffer(); if(!buffer) throw new Error('Buffer allocation failed');
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const position=gl.getAttribLocation(program,'a_position');
    if(position<0) throw new Error('Missing position');
    gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
    const u=Object.fromEntries(['resolution','time','intensity','preset','base','mid','high'].map(name=>[name,gl.getUniformLocation(program,'u_'+name)]));
    return {
      draw(data,time){
        if(gl.isContextLost()) throw new Error('Context lost');
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.uniform2f(u.resolution,canvas.width,canvas.height);
        gl.uniform1f(u.time,time);
        gl.uniform1f(u.intensity,data.intensity);
        gl.uniform1i(u.preset,PRESETS[data.preset].index);
        const [base,mid,high]=PALETTES[data.palette];
        gl.uniform3fv(u.base,base);gl.uniform3fv(u.mid,mid);gl.uniform3fv(u.high,high);
        gl.drawArrays(gl.TRIANGLES,0,3);
      },
      destroy:cleanup,
    };
  } catch {
    cleanup(); return null;
  }
}
// Pass a dedicated host element containing one decorative canvas.
// Host CSS supplies a static composition whether WebGL, JS, or motion is available.
export function mountMaterial(host, options = {}) {
  const canvas=host.querySelector(':scope > canvas');
  if(!canvas) throw new Error('Material canvas required');
  const query=matchMedia('(prefers-reduced-motion: reduce)');
  const state={data:normaliseMaterial(options.material), lowPower:options.lowPower===true,
    inView:true, renderer:null, frame:0, time:0, last:null, lastDraw:null, disposed:false};
  const callback=typeof options.onState==='function' ? options.onState : ()=>{};
  const canAnimate=()=>shouldAnimate({motion:state.data.motion,speed:state.data.speed,reducedMotion:query.matches,
    visible:!document.hidden,inView:state.inView,lowPower:state.lowPower,supported:!!state.renderer});
  function status(){
    const mode=!state.renderer || state.lowPower ? 'static-css' : canAnimate() ? 'animated' : 'still-webgl';
    callback({mode,reducedMotion:query.matches,material:{...state.data}});
  }
  function stop(){ if(state.frame) cancelAnimationFrame(state.frame);state.frame=0;state.last=null;state.lastDraw=null; }
  function fallback(){
    stop(); if(state.renderer) state.renderer.destroy();state.renderer=null;
    host.dataset.webgl='off'; status();
  }
  function render(){
    if(!state.renderer||state.lowPower||!state.inView||document.hidden) return false;
    try{
      const size=host.getBoundingClientRect();
      const [w,h]=bufferSize(size.width,size.height,window.devicePixelRatio);
      if(canvas.width!==w) canvas.width=w;
      if(canvas.height!==h) canvas.height=h;
      state.renderer.draw(state.data,state.time);
      host.dataset.webgl='on';return true;
    }catch{fallback();return false;}
  }
  function tick(now){
    state.frame=0;
    if(!canAnimate()){stop();status();return;}
    if(state.last===null)state.last=now;
    // Cap elapsed time to prevent a jump after a stalled frame.
    const dt=Math.min(100,Math.max(0,now-state.last));state.last=now;
    state.time=(state.time+dt*.001*(.12+state.data.speed*.55))%(Math.PI*40);
    if(state.lastDraw===null||now-state.lastDraw>=1000/24){
      if(!render()) return;
      state.lastDraw=now;
    }
    state.frame=requestAnimationFrame(tick);
  }
  function sync() {
    stop();
    host.dataset.preset=state.data.preset;host.dataset.palette=state.data.palette;
    if(state.lowPower){host.dataset.webgl='off';status();return;}
    if(!state.renderer){host.dataset.webgl='off';status();return;}
    if(query.matches) state.time=0;
    render();
    if(canAnimate())state.frame=requestAnimationFrame(tick);
    status();
  }
  function getRenderer(){try{return createRenderer(canvas);}catch{return null;}}
  function lost(e){e.preventDefault();fallback();}
  function restored(){if(!state.disposed){if(!state.lowPower)state.renderer=getRenderer();sync();}}
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',restored);
  const reduced=()=>sync();
  if(query.addEventListener)query.addEventListener('change',reduced);else query.addListener(reduced);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('resize',sync);
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(()=>sync()):null;
  resize?.observe(host);
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    state.inView=entries.some(entry=>entry.isIntersecting);sync();
  }):null;
  observer?.observe(host);
  if(!state.lowPower)state.renderer=getRenderer();
  sync();
  return {
    setMaterial(data){if(!state.disposed){state.data=normaliseMaterial(data);sync();}},
    setLowPower(value){ if(state.disposed)return;state.lowPower=value===true;
      if(state.lowPower){fallback();}
      else if(!state.renderer){state.renderer=getRenderer();}
      sync();
    },
    // A deterministic still for Director mode scrub; playback stays off until user opts in again.
    seek(seconds){if(state.disposed)return;state.data={...state.data,motion:false};
      state.time=clamp(seconds,0,0,240);sync();},
    getMaterial(){return {...state.data};},
    destroy(){if(state.disposed)return;state.disposed=true;stop();resize?.disconnect();observer?.disconnect();
      canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);
      if(query.removeEventListener)query.removeEventListener('change',reduced);else query.removeListener(reduced);
      document.removeEventListener('visibilitychange',sync);window.removeEventListener('resize',sync);
      if(state.renderer)state.renderer.destroy();
      state.renderer=null;host.dataset.webgl='off';
    },
  };
}

// Adapter for the studio shell's proposed listMaterials/createMaterial interface.
// Still returns a controller in CSS mode so preset and palette remain editable.
export function listMaterials() {
  return listCatalog(Object.keys(PRESETS));
}
export function createMaterial(canvas,{preset,params={},lowPower=false,onState}={}) {
  const host=canvas?.parentElement;
  if(!host || host.querySelector(':scope > canvas')!==canvas) return null;
  const fill=getFill(preset ?? params.preset);
  if(fill){
    const cleaned=cleanValues(fill.params, params||{});
    return mountFill(canvas,{fill,values:{...cleaned,motion:params?.motion===true},lowPower,onState});
  }
  host.classList.add('material-surface');
  canvas.setAttribute('aria-hidden','true');
  let mode='static-css';
  const controller=mountMaterial(host,{material:{...(params||{}),...(preset===undefined?{}:{preset})},lowPower,
    onState:state=>{mode=state.mode;if(typeof onState==='function')onState(state);}});
  return {
    get mode(){return mode;},
    setParams(value={}){controller.setMaterial({...controller.getMaterial(),...value});},
    start(){controller.setMaterial({...controller.getMaterial(),motion:true});},
    stop(){controller.setMaterial({...controller.getMaterial(),motion:false});},
    seek:controller.seek,setLowPower:controller.setLowPower,destroy:controller.destroy,
  };
}
