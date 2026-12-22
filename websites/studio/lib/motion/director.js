/**
 * South West Websites motion laboratory. Data-only cues, no imported CSS/JS.
 * The renderer owns its DOM; the director controls these reversible effects.
 */
export const PRESETS = Object.freeze({
  lift: Object.freeze([
    Object.freeze({ opacity: 0, transform: 'translateY(.72em)' }),
    Object.freeze({ opacity: 1, transform: 'translateY(0)' }),
  ]),
  reveal: Object.freeze([
    Object.freeze({ clipPath: 'inset(0 100% 0 0)', opacity: .25 }),
    Object.freeze({ clipPath: 'inset(0 0% 0 0)', opacity: 1 }),
  ]),
  settle: Object.freeze([
    Object.freeze({ opacity: 0, transform: 'translateY(.4em) scale(.88)' }),
    Object.freeze({ opacity: 1, transform: 'translateY(0) scale(1)' }),
  ]),
  fade: Object.freeze([
    Object.freeze({ opacity: 0 }),
    Object.freeze({ opacity: 1 }),
  ]),
});
export const EASINGS = Object.freeze({
  gentle: 'cubic-bezier(.22,.61,.36,1)',
  cinematic: 'cubic-bezier(.16,1,.3,1)',
  spring: 'cubic-bezier(.34,1.56,.64,1)',
  linear: 'linear',
});
const own = (obj, key) => Object.hasOwn(obj, key);
const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const TARGET = /^[a-z][a-z0-9_-]{0,63}$/;
const CUE_KEYS = new Set(['target','preset','startMs','durationMs','staggerMs','split','easing']);
const MAX_CUES = 24, MAX_WORDS = 80, MAX_TIMELINE = 20000;
const TAGS = /^(H[1-6]|P|DIV|SPAN|BLOCKQUOTE|FIGCAPTION)$/;
const FOCUSABLE = '[href],button,input,select,textarea,summary,[tabindex],[contenteditable],[role="button"],[role="link"]';
export function validateCues(input) {
  if (!Array.isArray(input) || input.length > MAX_CUES) throw new Error('Expected at most 24 motion cues');
  const targets = new Set();
  return input.map(c => {
    if (!c || typeof c !== 'object' || Array.isArray(c) ||
        ![Object.prototype,null].includes(Object.getPrototypeOf(c)) ||
        Object.keys(c).some(k => !CUE_KEYS.has(k))) throw new Error('Invalid motion cue');
    const {target, preset, startMs, durationMs, staggerMs=0, split='none', easing='gentle'} = c;
    if (typeof target !== 'string' || !TARGET.test(target) || targets.has(target)) throw new Error('Invalid or repeated motion target');
    if (typeof preset !== 'string' || !own(PRESETS,preset) || typeof easing !== 'string' || !own(EASINGS,easing)) throw new Error('Unknown preset or easing');
    if (!int(startMs,0,10000) || !int(durationMs,100,3000) || !int(staggerMs,0,120) ||
        !['none','words'].includes(split) || (split==='none' && staggerMs!==0) ||
        startMs+durationMs+staggerMs*(MAX_WORDS-1)>MAX_TIMELINE) throw new Error('Motion timing outside safe limits');
    targets.add(target);
    return Object.freeze({target,preset,startMs,durationMs,staggerMs,split,easing});
  });
}
export function wordParts(text) {
  return String(text).match(/\s+|\S+/gu) || [];
}
export function cueEnd(cue, count=1) {
  return cue.startMs+cue.durationMs+Math.max(0,count-1)*(cue.staggerMs??0);
}
/** Use only a trusted renderer scope and validated cue data. No arbitrary CSS selectors. */
export function createDirector(scope, input, options={}) {
  const cues=validateCues(input);
  const platform=scope.ownerDocument.defaultView;
  const preference=platform.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced=()=>options.reducedMotion===true||preference.matches;
  const onUpdate=typeof options.onUpdate==='function' ? options.onUpdate : ()=>{};
  let mode='cinematic', state='static', time=0, length=0, frame=0, previous=null;
  let disposed=false, records=[], capability=typeof platform.Element.prototype.animate==='function';
  const emit=()=>onUpdate(Object.freeze({state,mode,timeMs:time,durationMs:length,reducedMotion:reduced(),supported:capability}));
  const canAnimate=()=>!disposed&&capability&&mode==='cinematic'&&!reduced()&&cues.length>0;
  function stopClock() {
    if(frame) platform.cancelAnimationFrame(frame);
    frame=0; previous=null;
  }
  function release() {
    stopClock();
    for(const {animations,element,original} of records) {
      for(const animation of animations) animation.cancel();
      if(original) element.replaceChildren(...original);
    }
    records=[];
  }
  function staticView() {
    release(); time=0; state='static'; emit();
  }
  function targets() {
    const all=Array.from(scope.querySelectorAll('[data-motion-id]'));
    return cues.map(cue=>{
      const matching=all.filter(e=>e.getAttribute('data-motion-id')===cue.target);
      if(matching.length!==1) throw new Error('Motion target missing or duplicated: '+cue.target);
      const e=matching[0];
      if(!TAGS.test(e.tagName) || e.matches(FOCUSABLE) || e.closest(FOCUSABLE) ||
          e.querySelector(FOCUSABLE) || e.childElementCount!==0 ||
          Array.from(e.childNodes).some(n=>n.nodeType!==3)) throw new Error('Motion target must be simple noninteractive text: '+cue.target);
      const text=e.textContent;
      if(!text.trim() || text.length>1200) throw new Error('Motion target text length outside limits');
      const parts=cue.split==='words'?wordParts(text):[text];
      const count=parts.filter(p=>p.trim()).length;
      if(count>MAX_WORDS) throw new Error('Too many animated words');
      return {cue,element:e,parts,count};
    });
  }
  function prepare() {
    if(records.length) return true;
    if(!canAnimate()) return false;
    try {
      const plans=targets();
      if(plans.reduce((n,p)=>n+p.count,0)>240) throw new Error('Scene exceeds 240 animated elements');
      length=0;
      for(const {cue,element,parts,count} of plans) {
        const record={element,animations:[],original:null};
        records.push(record);
        let nodes=[element];
        if(cue.split==='words') {
          record.original=Array.from(element.childNodes);
          // Keep one coherent accessible name and exact original text flow.
          const doc=element.ownerDocument, full=doc.createElement('span'), visual=doc.createElement('span');
          full.className='motion-sr-only'; full.textContent=element.textContent;
          visual.setAttribute('aria-hidden','true');
          nodes=[];
          for(const part of parts) {
            if(!part.trim()) visual.append(doc.createTextNode(part));
            else {
              const span=doc.createElement('span');
              span.className='motion-word';span.textContent=part;visual.append(span);nodes.push(span);
            }
          }
          element.replaceChildren(full,visual);
        }
        nodes.forEach((node,i)=>{
          const animation=node.animate(PRESETS[cue.preset],{
            delay:cue.startMs+i*cue.staggerMs, duration:cue.durationMs,
            easing:EASINGS[cue.easing], fill:'both',
          });
          record.animations.push(animation);
          animation.pause(); animation.currentTime=0;
        });
        length=Math.max(length,cueEnd(cue,count));
      }
      return true;
    } catch(error) {
      // If a browser or target is unsupported, always restore readable content.
      release();time=0;state='static';
      if(typeof options.onError==='function') options.onError(error);
      emit();return false;
    }
  }
  function seek(ms) {
    if(disposed||!Number.isFinite(ms)) return;
    stopClock();
    if(!prepare()){staticView();return;}
    time=Math.min(length,Math.max(0,ms));state='paused';
    for(const {animations} of records) for(const a of animations) a.currentTime=time;
    // At final frame, discard fills so authored CSS is restored.
    if(time===length){release();state='complete';}
    emit();
  }
  function tick(now) {
    frame=0;
    if(state!=='playing'||!canAnimate()){staticView();return;}
    if(previous!==null) time=Math.min(length,time+Math.max(0,now-previous));
    previous=now;
    for(const {animations} of records) for(const a of animations) a.currentTime=time;
    if(time>=length){release();state='complete';emit();return;}
    emit();
    if(state==='playing') frame=platform.requestAnimationFrame(tick);
  }
  function play() {
    if(!prepare()){staticView();return false;}
    if(state==='playing') return true;
    if(time>=length) time=0;
    state='playing';previous=null;emit();
    if(state==='playing') frame=platform.requestAnimationFrame(tick);
    return true;
  }
  function pause() {
    if(state!=='playing') return;
    stopClock();state='paused';emit();
  }
  function setMode(next) {
    if(!['cinematic','professional'].includes(next)) throw new Error('Unknown presentation mode');
    mode=next;staticView();
  }
  const changed=()=>staticView();
  const hidden=()=>{if(scope.ownerDocument.hidden&&state==='playing') staticView();};
  preference.addEventListener?.('change',changed);
  scope.ownerDocument.addEventListener('visibilitychange',hidden);
  emit();
  return Object.freeze({
    play,pause,seek,setMode,reset:staticView,
    durationMs(){return records.length?length:Math.max(0,...targets().map(({cue,count})=>cueEnd(cue,count)));},
    dispose(){
      disposed=true;release();
      preference.removeEventListener?.('change',changed);
      scope.ownerDocument.removeEventListener('visibilitychange',hidden);
      state='static';
    },
  });
}

/** Adapter for the Studio integration contract. All timeline times are milliseconds. */
export function createTimeline(scope,cues,options={}) {
  if(!Array.isArray(cues)||cues.length>MAX_CUES) throw new Error('Expected at most 24 motion cues');
  const keys=new Set(['target','preset','at','duration','easing','stagger','split']);
  const normalized=cues.map(c=>{
    if(!c||typeof c!=='object'||Array.isArray(c)||![Object.prototype,null].includes(Object.getPrototypeOf(c))||
       Object.keys(c).some(k=>!keys.has(k))) throw new Error('Invalid timeline cue');
    return {target:c.target,preset:c.preset,startMs:c.at,durationMs:c.duration,
      easing:c.easing??'gentle',staggerMs:c.stagger??0,split:c.split??(c.stagger!==undefined?'words':'none')};
  });
  const director=createDirector(scope,normalized,options);
  return Object.freeze({
    play:director.play,pause:director.pause,seek:director.seek,
    get duration(){return director.durationMs();},destroy:director.dispose,
  });
}
