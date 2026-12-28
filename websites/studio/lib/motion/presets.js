/**
 * Curated motion library: implemented from trusted constants, not imported CSS.
 * The IDs are the portable document contract. Existing IDs never change.
 */
const pair=(a,b)=>[a,b];
const k=(transform,opacity=1)=>({transform,opacity});
const p3=(x=0,y=0,z=0,rx=0,ry=0,rz=0,s=1)=>'perspective(700px) translate3d('+x+'px,'+y+'px,'+z+'px) rotateX('+rx+'deg) rotateY('+ry+'deg) rotateZ('+rz+'deg) scale('+s+')';
const key=(offset,transform,opacity=1)=>({offset,transform,opacity});
const identity=p3();
const raw={
  lift: pair(k('translateY(.72em)',0),k('translateY(0)')),
  reveal: pair({clipPath:'inset(0 100% 0 0)',opacity:.25},{clipPath:'inset(0 0% 0 0)',opacity:1}),
  settle: pair(k('translateY(.4em) scale(.88)',0),k('translateY(0) scale(1)')),
  fade: pair({opacity:0},{opacity:1}),
  'slide-left':pair(k('translateX(-1.5em)',0),k('translateX(0)')),
  'slide-right':pair(k('translateX(1.5em)',0),k('translateX(0)')),
  drop:pair(k('translateY(-1.4em)',0),k('translateY(0)')),
  zoom:pair(k('scale(.55)',0),k('scale(1)')),
  focus:pair({opacity:0,filter:'blur(7px)'},{opacity:1,filter:'blur(0px)'}),
  'flip-x':[key(0,p3(0,0,0,-75),0),key(.75,p3(0,0,0,10)),key(1,identity)],
  'flip-y':[key(0,p3(0,0,0,0,-80),0),key(.78,p3(0,0,0,0,8)),key(1,identity)],
  orbit:[key(0,p3(-36,18,-110,12,-45,-12,.85),0),key(.5,p3(18,-8,30,-6,17,5,1.04)),key(1,identity)],
  tilt:[key(0,p3(0,14,-60,-28,-30,12,.9),0),key(.72,p3(0,-3,8,5,7,-3,1.02)),key(1,identity)],
  roll:[key(0,p3(-26,16,-50,0,-12,-40,.75),0),key(.7,p3(5,-3,5,0,5,7,1.03)),key(1,identity)],
  dolly:[key(0,p3(0,0,-250,0,0,0,.9),0),key(.68,p3(0,0,20,0,0,0,1.02)),key(1,identity)],
  bounce:[key(0,'translateY(1.1em) scale(.90)',0),key(.45,'translateY(-.22em) scale(1.05)'),key(.68,'translateY(.10em) scale(.97)'),key(.85,'translateY(-.035em) scale(1.015)'),key(1,'translateY(0) scale(1)')],
  elastic:[key(0,'scale(.55)',0),key(.4,'scale(1.19)'),key(.6,'scale(.92)'),key(.76,'scale(1.06)'),key(.9,'scale(.98)'),key(1,'scale(1)')],
  swing:[key(0,'rotate(-16deg)',0),key(.38,'rotate(12deg)'),key(.62,'rotate(-7deg)'),key(.82,'rotate(3deg)'),key(1,'rotate(0deg)')],
  pulse:[key(0,'scale(1)'),key(.5,'scale(1.12)'),key(1,'scale(1)')],
  shake:[key(0,'translateX(0)'),key(.2,'translateX(-.20em)'),key(.4,'translateX(.20em)'),key(.6,'translateX(-.12em)'),key(.8,'translateX(.08em)'),key(1,'translateX(0)')],
  turntable:[key(0,p3(0,0,0,0,-360),0),key(.25,p3(0,0,0,0,-270),.7),key(.5,p3(0,0,0,0,-180)),key(.75,p3(0,0,0,0,-90)),key(1,identity)],
  // Rises from below its own box into place, like a sun coming up; added 28 Dec 2026.
  rise:[key(0,'translateY(60%) scale(.96)',0),key(.7,'translateY(-2%) scale(1.01)'),key(1,'translateY(0) scale(1)')],
  spotlight:[{offset:0,opacity:.22,clipPath:'circle(4% at 50% 50%)'},{offset:.7,opacity:1,clipPath:'circle(80% at 50% 50%)'},{offset:1,opacity:1,clipPath:'circle(100% at 50% 50%)'}],
};
export const PRESETS=Object.freeze(Object.fromEntries(Object.entries(raw).map(([id,frames])=>[id,Object.freeze(frames.map(Object.freeze))])));
export const PRESET_LABELS=Object.freeze({
 lift:'Lift',reveal:'Reveal',settle:'Settle',fade:'Fade in','slide-left':'Slide from left','slide-right':'Slide from right',drop:'Drop in',
 zoom:'Zoom in',focus:'Lens focus','flip-x':'3D flip X','flip-y':'3D flip Y',orbit:'3D orbit',tilt:'3D tilt',roll:'3D roll',
 dolly:'3D camera dolly',bounce:'Bounce',elastic:'Elastic settle',swing:'Swing',pulse:'Pulse',shake:'Shake',turntable:'3D turntable',spotlight:'Spotlight',rise:'Rise into place',
});
export { EASINGS } from './easings.js?v=b84640f';
// Scene recipes are prebuilt, finite cue sequences; editor supplies explicit trusted target IDs.
const recipes={
 editorial:[['eyebrow','fade',0,550,'none',0,'gentle'],['headline','lift',140,850,'words',70,'cinematic'],['copy','fade',770,500,'none',0,'gentle']],
 'film-opening':[['eyebrow','reveal',0,650,'none',0,'gentle'],['headline','dolly',120,1250,'words',55,'expo-out'],['copy','focus',800,750,'none',0,'gentle']],
 'sports-broadcast':[['eyebrow','slide-left',0,440,'none',0,'cubic-out'],['headline','bounce',160,800,'words',45,'cinematic'],['object','orbit',300,1050,'none',0,'cubic-out'],['copy','reveal',750,600,'none',0,'gentle']],
 'product-reveal':[['object','turntable',0,1800,'none',0,'sine-in-out'],['headline','flip-y',250,950,'words',55,'cubic-out'],['copy','slide-right',1000,750,'none',0,'gentle']],
 'community-welcome':[['eyebrow','fade',0,400,'none',0,'gentle'],['headline','settle',120,650,'words',55,'gentle'],['copy','lift',700,750,'none',0,'quad-out']],
 'kinetic-type':[['headline','elastic',0,1050,'graphemes',30,'cinematic'],['copy','slide-left',700,850,'words',45,'quad-out']],
};
export const SEQUENCE_LABELS=Object.freeze({editorial:'Editorial opener','film-opening':'Film opening','sports-broadcast':'Sports broadcast','product-reveal':'Product reveal','community-welcome':'Community welcome','kinetic-type':'Kinetic typography'});
export function sequenceCues(name,targets) {
 if(typeof name!=='string'||!Object.hasOwn(recipes,name)||!targets||typeof targets!=='object'||Array.isArray(targets))throw new Error('Unknown motion sequence or target mapping');
 return recipes[name].filter(([slot])=>Object.hasOwn(targets,slot)&&targets[slot]!=null).map(([slot,preset,startMs,durationMs,split,staggerMs,easing])=>({target:targets[slot],preset,startMs,durationMs,split,staggerMs,easing}));
}

export { TEXT_ANIMATIONS } from './text-animations.js?v=b84640f';
export { SCENE_MOTION } from './scene-motion.js?v=b84640f';
export { compileMotion, cleanMotionValues, findMotion } from './compile.js?v=b84640f';
export { createMotionPlayer } from './player.js?v=b84640f';
export { checkMotionItem, checkMotionLibrary } from './schema.js?v=b84640f';
