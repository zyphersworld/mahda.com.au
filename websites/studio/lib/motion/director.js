/**
 * Greene Sites motion laboratory. Data-only cues, no imported CSS/JS.
 * The renderer owns its DOM; the director controls these reversible effects.
 */
import {PRESETS,EASINGS,PRESET_LABELS,SEQUENCE_LABELS,sequenceCues,TEXT_ANIMATIONS,SCENE_MOTION} from './presets.js?v=0d6d0db';
export {PRESETS,EASINGS,PRESET_LABELS,SEQUENCE_LABELS,sequenceCues,TEXT_ANIMATIONS,SCENE_MOTION};
export const TEXT_PRESETS_PLAYABLE = true;
const own = (obj, key) => Object.hasOwn(obj, key);
const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const TARGET = /^[a-z][a-z0-9_-]{0,63}$/;
const CUE_KEYS = new Set(['target','preset','startMs','durationMs','staggerMs','split','easing']);
const MAX_CUES = 24, MAX_WORDS = 80, MAX_TIMELINE = 20000;
const TEXT_BY_ID = new Map(TEXT_ANIMATIONS.map(item => [item.id, item]));
const TEXT_SPLIT = Object.freeze({whole:'none', word:'words', line:'words', letter:'graphemes'});
const textItem = (id) => TEXT_BY_ID.get(id) || null;
function framesFor(preset) {
  if (own(PRESETS, preset)) return PRESETS[preset];
  return textItem(preset)?.keyframes;
}
const TAGS = /^(H[1-6]|P|DIV|SPAN|BLOCKQUOTE|FIGCAPTION|STRONG|EM|B|I|SMALL)$/;
// Only renderer-owned noninteractive wrappers opt into object motion.
const OBJECT_TAGS = /^(DIV|SPAN|FIGURE|IMG|SVG|CANVAS)$/;
const UNSAFE = '[href],button,input,select,textarea,summary,[contenteditable]:not([contenteditable="false"]),[role]:not([role="img"]),audio,video,iframe,object,embed,script,style';
const FOCUSABLE = UNSAFE+', [tabindex]';
// A non-tabbable structural skip-link destination (e.g. Studio #stage) is safe.
const INTERACTIVE_ANCESTOR=UNSAFE+', [tabindex]:not([tabindex="-1"])';
export function validateCues(input) {
  if (!Array.isArray(input) || input.length > MAX_CUES) throw new Error('Expected at most 24 motion cues');
  const targets = new Set();
  return input.map(c => {
    if (!c || typeof c !== 'object' || Array.isArray(c) ||
        ![Object.prototype,null].includes(Object.getPrototypeOf(c)) ||
        Object.keys(c).some(k => !CUE_KEYS.has(k))) throw new Error('Invalid motion cue');
    const {target, preset, startMs} = c;
    const text = typeof preset === 'string' ? textItem(preset) : null;
    const durationMs = c.durationMs !== undefined ? c.durationMs : text?.durationMs;
    const staggerMs = c.staggerMs !== undefined ? c.staggerMs : (text ? text.staggerMs : 0);
    const split = text ? TEXT_SPLIT[text.split] : (c.split !== undefined ? c.split : 'none');
    const easing = c.easing !== undefined ? c.easing : (text ? text.easing : 'gentle');
    if (typeof target !== 'string' || !TARGET.test(target) || targets.has(target)) throw new Error('Invalid or repeated motion target');
    if (typeof preset !== 'string' || (!own(PRESETS,preset) && !text) || typeof easing !== 'string' || !own(EASINGS,easing)) throw new Error('Unknown preset or easing');
    if (!int(startMs,0,10000) || !int(durationMs,100,3000) || !int(staggerMs,0,120) ||
        !['none','words','graphemes'].includes(split) || (split==='none' && staggerMs!==0) ||
        startMs+durationMs+staggerMs*(MAX_WORDS-1)>MAX_TIMELINE) throw new Error('Motion timing outside safe limits');
    targets.add(target);
    return Object.freeze({target,preset,startMs,durationMs,staggerMs,split,easing});
  });
}
export function wordParts(text) {
  return String(text).match(/\s+|\S+/gu) || [];
}
export function graphemeParts(text) {
  if(typeof Intl.Segmenter!=='function') return wordParts(text);
  // Contextual-script shaping is lost when individual glyphs become boxes. 
  // Keep these words intact rather than splitting Arabic/Indic scripts into letters.
  if(/[\u0590-\u08FF\u0900-\u0DFF\u1780-\u17FF]/u.test(text)) return wordParts(text);
  return Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(String(text)),s=>s.segment);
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
  let skipped=[];
  let mode='cinematic', state='static', time=0, length=0, frame=0, previous=null;
  let disposed=false, records=[], capability=typeof platform.Element.prototype.animate==='function';
  const emit=()=>onUpdate(Object.freeze({state,mode,timeMs:time,durationMs:length,reducedMotion:reduced(),supported:capability,skipped:Object.freeze([...skipped])}));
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
  function targets(report=false) {
    const all=Array.from(scope.querySelectorAll('[data-motion-id]'));
    const plans=[], ignored=[];
    for(const cue of cues) {
      const matching=all.filter(e=>e.getAttribute('data-motion-id')===cue.target);
      if(!matching.length){ignored.push(cue.target);continue;} // optional content is absent
      if(matching.length!==1) throw new Error('Duplicate motion target: '+cue.target);
      const e=matching[0], object=e.getAttribute('data-motion-object')!==null;
      // The studio's plain text is temporarily keyboard-focusable. Permit only its
      // own editor tab stop, never a real interactive target, ancestor or child.
      const editType=e.getAttribute('data-edit-type');
      const editorTab=e.getAttribute('data-edit')!==null&&['text','rich'].includes(editType);
      const focusableSelf=e.matches(UNSAFE)||(e.matches('[tabindex]')&&!editorTab)||e.ownerDocument.activeElement===e;
      if(focusableSelf||e.parentElement?.closest(INTERACTIVE_ANCESTOR)||e.querySelector(FOCUSABLE))
        throw new Error('Motion target must be noninteractive: '+cue.target);
      if(object) {
        if(cue.split!=='none'||!OBJECT_TAGS.test(e.tagName.toUpperCase())) throw new Error('Object motion requires a trusted inert wrapper and no text splitting');
        plans.push({cue,element:e,parts:[],count:1,object:true});continue;
      }
      if(!TAGS.test(e.tagName)||e.childElementCount!==0||
          Array.from(e.childNodes).some(n=>n.nodeType!==3)) throw new Error('Motion target must be simple noninteractive text: '+cue.target);
      const text=e.textContent;
      if(!text.trim()){ignored.push(cue.target);continue;}
      if(text.length>1200) throw new Error('Motion target text length outside limits');
      const parts=cue.split==='words'?wordParts(text):cue.split==='graphemes'?graphemeParts(text):[text];
      const count=parts.filter(p=>p.trim()).length;
      if(count>MAX_WORDS) throw new Error('Too many animated text units');
      plans.push({cue,element:e,parts,count,object:false});
    }
    if(report) skipped=ignored;
    return plans;
  }
  function prepare() {
    if(records.length) return true;
    if(!canAnimate()) return false;
    try {
      const plans=targets(true);
      if(!plans.length) return false;
      if(plans.reduce((n,p)=>n+p.count,0)>240) throw new Error('Scene exceeds 240 animated elements');
      length=0;
      for(const {cue,element,parts,count} of plans) {
        const record={element,animations:[],original:null};
        records.push(record);
        let nodes=[element];
        if(cue.split!=='none') {
          record.original=Array.from(element.childNodes);
          // Keep one coherent accessible name and exact original text flow.
          const doc=element.ownerDocument, full=doc.createElement('span'), visual=doc.createElement('span');
          full.className='motion-sr-only'; full.textContent=element.textContent;
          visual.setAttribute('aria-hidden','true');
          nodes=[];
          let group=null;
          for(const part of parts) {
            if(!part.trim()) {visual.append(doc.createTextNode(part));group=null;}
            else {
              // When splitting glyphs, keep whole words together for responsive line breaks.
              if(cue.split==='graphemes'&&!group) {
                group=doc.createElement('span');group.className='motion-word';visual.append(group);
              }
              const span=doc.createElement('span');
              span.className='motion-word';span.textContent=part;(group||visual).append(span);nodes.push(span);
            }
          }
          element.replaceChildren(full,visual);
        }
        nodes.forEach((node,i)=>{
          const animation=node.animate(framesFor(cue.preset),{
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
  const hidden=()=>{if(scope.ownerDocument.hidden&&(state==='playing'||state==='paused')) staticView();};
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
