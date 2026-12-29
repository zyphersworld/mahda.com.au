/**
 * Greene Sites motion laboratory. Data-only cues, no imported CSS/JS.
 * The renderer owns its DOM; the director controls these reversible effects.
 */
import {PRESETS,EASINGS,PRESET_LABELS,SEQUENCE_LABELS,sequenceCues,TEXT_ANIMATIONS,SCENE_MOTION} from './presets.js?v=30482f9';
export {PRESETS,EASINGS,PRESET_LABELS,SEQUENCE_LABELS,sequenceCues,TEXT_ANIMATIONS,SCENE_MOTION};
export const TEXT_PRESETS_PLAYABLE = true;
const own = (obj, key) => Object.hasOwn(obj, key);
const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const TARGET = /^[a-z][a-z0-9_-]{0,63}$/;
const CUE_KEYS = new Set(['target','preset','startMs','durationMs','staggerMs','split','easing','phase','iterations']);
// A cue plays as the scene comes in, holds (repeats while the scene shows), or exits on request.
const PHASES = ['in','hold','exit'];
// A target may stack up to four cues (a slide and a zoom, say); they add together.
const MAX_CUES = 48, MAX_PER_TARGET = 4, MAX_WORDS = 80, MAX_TIMELINE = 20000;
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
  if (!Array.isArray(input) || input.length > MAX_CUES) throw new Error('Expected at most 48 motion cues');
  const targets = new Map();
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
    if (typeof target !== 'string' || !TARGET.test(target) || (targets.get(target) || 0) >= MAX_PER_TARGET) throw new Error('Invalid motion target, or more than 4 cues on one target');
    if (typeof preset !== 'string' || (!own(PRESETS,preset) && !text) || typeof easing !== 'string' || !own(EASINGS,easing)) throw new Error('Unknown preset or easing');
    if (!int(startMs,0,10000) || !int(durationMs,100,3000) || !int(staggerMs,0,120) ||
        !['none','words','graphemes'].includes(split) || (split==='none' && staggerMs!==0) ||
        startMs+durationMs+staggerMs*(MAX_WORDS-1)>MAX_TIMELINE) throw new Error('Motion timing outside safe limits');
    const phase = c.phase !== undefined ? c.phase : 'in';
    const iterations = c.iterations !== undefined ? c.iterations : 1;
    if (!PHASES.includes(phase) || !(iterations === 'infinite' || int(iterations,1,20)) || (iterations !== 1 && phase !== 'hold') ||
        (iterations !== 'infinite' && startMs+durationMs*iterations+staggerMs*(MAX_WORDS-1)>MAX_TIMELINE)) throw new Error('Unknown phase, or repeats outside safe limits');
    targets.set(target, (targets.get(target) || 0) + 1);
    const out = {target,preset,startMs,durationMs,staggerMs,split,easing};
    if (phase !== 'in') out.phase = phase;
    if (iterations !== 1) out.iterations = iterations;
    return Object.freeze(out);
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
  // A hold that keeps going counts once here; after the scene's timeline it goes on by itself.
  const times = cue.iterations === 'infinite' ? 1 : (cue.iterations ?? 1);
  return cue.startMs+cue.durationMs*times+Math.max(0,count-1)*(cue.staggerMs??0);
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
  let active='in', loops=new Set();
  let disposed=false, records=[], capability=typeof platform.Element.prototype.animate==='function';
  const emit=()=>onUpdate(Object.freeze({state,mode,timeMs:time,durationMs:length,reducedMotion:reduced(),supported:capability,skipped:Object.freeze([...skipped])}));
  const canAnimate=()=>!disposed&&capability&&mode==='cinematic'&&!reduced()&&cues.length>0;
  function stopClock() {
    if(frame) platform.cancelAnimationFrame(frame);
    frame=0; previous=null;
  }
  function release() {
    stopClock();
    loops.clear();
    for(const {animations,element,original} of records) {
      for(const animation of animations) animation.cancel();
      if(original) element.replaceChildren(...original);
    }
    records=[];
  }
  function staticView() {
    release(); active='in'; time=0; state='static'; emit();
  }
  // One plan per target element, with every cue on it. Its text is split once, as finely as
  // any of its cues asks: words, or letters grouped in words.
  function targets(report=false) {
    const all=Array.from(scope.querySelectorAll('[data-motion-id]'));
    const plans=[], ignored=[], byTarget=new Map();
    // The scene's own play runs its in and hold cues; exit() runs its exit cues.
    for(const cue of cues.filter(c=>active==='exit'?c.phase==='exit':c.phase!=='exit')) {
      if(!byTarget.has(cue.target)) byTarget.set(cue.target,[]);
      byTarget.get(cue.target).push(cue);
    }
    for(const [target,list] of byTarget) {
      const matching=all.filter(e=>e.getAttribute('data-motion-id')===target);
      if(!matching.length){ignored.push(target);continue;} // optional content is absent
      if(matching.length!==1) throw new Error('Duplicate motion target: '+target);
      const e=matching[0], object=e.getAttribute('data-motion-object')!==null;
      // The studio's plain text is temporarily keyboard-focusable. Permit only its
      // own editor tab stop, never a real interactive target, ancestor or child.
      const editType=e.getAttribute('data-edit-type');
      const editorTab=e.getAttribute('data-edit')!==null&&['text','rich'].includes(editType);
      const focusableSelf=e.matches(UNSAFE)||(e.matches('[tabindex]')&&!editorTab)||e.ownerDocument.activeElement===e;
      if(focusableSelf||e.parentElement?.closest(INTERACTIVE_ANCESTOR)||e.querySelector(FOCUSABLE))
        throw new Error('Motion target must be noninteractive: '+target);
      if(object) {
        if(list.some(c=>c.split!=='none')||!OBJECT_TAGS.test(e.tagName.toUpperCase())) throw new Error('Object motion requires a trusted inert wrapper and no text splitting');
        plans.push({cues:list,element:e,finest:'none',words:[],letters:[],counts:list.map(()=>1),units:1});continue;
      }
      if(!TAGS.test(e.tagName)||e.childElementCount!==0||
          Array.from(e.childNodes).some(n=>n.nodeType!==3)) throw new Error('Motion target must be simple noninteractive text: '+target);
      const text=e.textContent;
      if(!text.trim()){ignored.push(target);continue;}
      if(text.length>1200) throw new Error('Motion target text length outside limits');
      const finest=list.some(c=>c.split==='graphemes')?'graphemes':list.some(c=>c.split==='words')?'words':'none';
      const words=finest==='none'?[]:wordParts(text);
      const letters=finest==='graphemes'?graphemeParts(text):[];
      const wordCount=words.filter(p=>p.trim()).length, letterCount=letters.filter(p=>p.trim()).length;
      const counts=list.map(c=>c.split==='words'?wordCount:c.split==='graphemes'?letterCount:1);
      if(Math.max(...counts)>MAX_WORDS) throw new Error('Too many animated text units');
      plans.push({cues:list,element:e,finest,words,letters,counts,units:Math.max(1,wordCount,letterCount)});
    }
    if(report) skipped=ignored;
    return plans;
  }
  // Split a cue's frames: moves add to what the element already has (its own place, or another
  // cue's move), while fades, blurs and clips replace.
  function framesOf(preset,keepOpacity) {
    const MOVE=['transform','translate','scale','rotate'];
    const move=[], look=[];
    for(const f of framesFor(preset)) {
      const m={}, l={};
      for(const [k,v] of Object.entries(f)) {
        if(k==='offset'){m.offset=v;l.offset=v;}
        else if(MOVE.includes(k)) m[k]=v;
        else if(k!=='opacity'||keepOpacity) l[k]=v;
      }
      move.push(m);look.push(l);
    }
    const has=(list)=>list.some(f=>Object.keys(f).some(k=>k!=='offset'));
    return {move:has(move)?move:null,look:has(look)?look:null};
  }
  function prepare() {
    if(records.length) return true;
    if(!canAnimate()) return false;
    try {
      const plans=targets(true);
      if(!plans.length) return false;
      if(plans.reduce((n,p)=>n+p.units,0)>240) throw new Error('Scene exceeds 240 animated elements');
      length=0;
      for(const {cues:list,element,finest,words,letters,counts} of plans) {
        const record={element,animations:[],original:null};
        records.push(record);
        let wordNodes=[], letterNodes=[];
        if(finest!=='none') {
          record.original=Array.from(element.childNodes);
          // Keep one coherent accessible name and exact original text flow.
          const doc=element.ownerDocument, full=doc.createElement('span'), visual=doc.createElement('span');
          full.className='motion-sr-only'; full.textContent=element.textContent;
          visual.setAttribute('aria-hidden','true');
          if(finest==='words') {
            for(const part of words) {
              if(!part.trim()) visual.append(doc.createTextNode(part));
              else {const span=doc.createElement('span');span.className='motion-word';span.textContent=part;visual.append(span);wordNodes.push(span);}
            }
          } else {
            let group=null;
            for(const part of letters) {
              if(!part.trim()) {visual.append(doc.createTextNode(part));group=null;}
              else {
                // When splitting glyphs, keep whole words together for responsive line breaks.
                if(!group) {group=doc.createElement('span');group.className='motion-word';visual.append(group);wordNodes.push(group);}
                const span=doc.createElement('span');
                span.className='motion-word';span.textContent=part;group.append(span);letterNodes.push(span);
              }
            }
          }
          element.replaceChildren(full,visual);
        }
        // The first cue to start plays as it always has. Each later one on the same target adds
        // its move to the first, and only the first cue that fades decides the fade, so a later
        // one can't snap the element back to invisible.
        const order=list.map((cue,i)=>i).sort((x,y)=>list[x].startMs-list[y].startMs);
        let fadeTaken=false;
        order.forEach((i,k)=>{
          const cue=list[i];
          const fades=framesFor(cue.preset).some(f=>own(f,'opacity'));
          const parts=k===0?[[framesFor(cue.preset),'replace']]:(({move,look})=>[[move,'add'],[look,'replace']])(framesOf(cue.preset,!fadeTaken));
          if(fades) fadeTaken=true;
          const nodes=cue.split==='words'?wordNodes:cue.split==='graphemes'?letterNodes:[element];
          nodes.forEach((node,n)=>{
            const hold=cue.phase==='hold';
            const timing={delay:cue.startMs+n*cue.staggerMs,duration:cue.durationMs,easing:EASINGS[cue.easing],fill:hold?'none':'both',
              iterations:hold?(cue.iterations==='infinite'?Infinity:(cue.iterations??1)):1,
              // An entrance used as an exit plays backwards, so it leaves the way it came in.
              // The text library's own exits already play outwards.
              direction:cue.phase==='exit'&&textItem(cue.preset)?.group!=='Exits'?'reverse':'normal'};
            for(const [frames,composite] of parts) {
              if(!frames) continue;
              const animation=node.animate(frames,composite==='add'?{...timing,composite}:timing);
              record.animations.push(animation);
              if(cue.phase==='hold'&&cue.iterations==='infinite') loops.add(animation);
              animation.pause(); animation.currentTime=0;
            }
          });
          length=Math.max(length,cueEnd(cue,counts[i]));
        });
      }
      return true;
    } catch(error) {
      // If a browser or target is unsupported, always restore readable content.
      release();time=0;state='static';
      if(typeof options.onError==='function') options.onError(error);
      emit();return false;
    }
  }
  // The end of the timeline. In and finite cues let go, so authored CSS is restored; holds that
  // keep going go on by themselves while the scene shows. After exit(), the exit's last frame
  // stays until the scene plays or is reset.
  function complete() {
    stopClock();state='complete';
    if(active==='exit') return;
    const keep=[];
    for(const r of records) {
      r.animations=r.animations.filter(a=>{if(loops.has(a)&&canAnimate()){a.play();return true;}a.cancel();return false;});
      if(r.animations.length) keep.push(r); else if(r.original) r.element.replaceChildren(...r.original);
    }
    records=keep;
  }
  // Coming back from a finished timeline or an exit starts again from fresh animations.
  function fresh() {
    if(active==='exit'||(state==='complete'&&records.length)){release();active='in';}
  }
  function seek(ms) {
    if(disposed||!Number.isFinite(ms)) return;
    stopClock();
    fresh();
    if(!prepare()){staticView();return;}
    time=Math.min(length,Math.max(0,ms));state='paused';
    for(const {animations} of records) for(const a of animations) a.currentTime=time;
    // At final frame, discard fills so authored CSS is restored.
    if(time===length) complete();
    emit();
  }
  function tick(now) {
    frame=0;
    if(state!=='playing'||!canAnimate()){staticView();return;}
    if(previous!==null) time=Math.min(length,time+Math.max(0,now-previous));
    previous=now;
    for(const {animations} of records) for(const a of animations) a.currentTime=time;
    if(time>=length){complete();emit();return;}
    emit();
    if(state==='playing') frame=platform.requestAnimationFrame(tick);
  }
  function play() {
    fresh();
    return start();
  }
  // Plays the scene's exit cues now, on request (a broadcast deck, or a preview in the studio).
  function exit() {
    release();active='exit';time=0;state='static';
    if(!cues.some(c=>c.phase==='exit')){active='in';return false;}
    return start();
  }
  function start() {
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
    play,pause,seek,setMode,exit,reset:staticView,
    durationMs(){return records.length?length:Math.max(0,...targets().flatMap(({cues:list,counts})=>list.map((cue,i)=>cueEnd(cue,counts[i]))));},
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
  if(!Array.isArray(cues)||cues.length>MAX_CUES) throw new Error('Expected at most 48 motion cues');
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
