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
  spotlight:[{offset:0,opacity:.22,clipPath:'circle(4% at 50% 50%)'},{offset:.7,opacity:1,clipPath:'circle(80% at 50% 50%)'},{offset:1,opacity:1,clipPath:'circle(100% at 50% 50%)'}],
};
export const PRESETS=Object.freeze(Object.fromEntries(Object.entries(raw).map(([id,frames])=>[id,Object.freeze(frames.map(Object.freeze))])));
export const PRESET_LABELS=Object.freeze({
 lift:'Lift',reveal:'Reveal',settle:'Settle',fade:'Fade in','slide-left':'Slide from left','slide-right':'Slide from right',drop:'Drop in',
 zoom:'Zoom in',focus:'Lens focus','flip-x':'3D flip X','flip-y':'3D flip Y',orbit:'3D orbit',tilt:'3D tilt',roll:'3D roll',
 dolly:'3D camera dolly',bounce:'Bounce',elastic:'Elastic settle',swing:'Swing',pulse:'Pulse',shake:'Shake',turntable:'3D turntable',spotlight:'Spotlight',
});
export const EASINGS=Object.freeze({
 gentle:'cubic-bezier(.22,.61,.36,1)',cinematic:'cubic-bezier(.16,1,.3,1)',spring:'cubic-bezier(.34,1.56,.64,1)',linear:'linear',smooth:'ease',
 'ease-in':'ease-in','ease-out':'ease-out','ease-in-out':'ease-in-out',
 'sine-in':'cubic-bezier(.47,0,.745,.715)','sine-out':'cubic-bezier(.39,.575,.565,1)','sine-in-out':'cubic-bezier(.445,.05,.55,.95)',
 'quad-in':'cubic-bezier(.55,.085,.68,.53)','quad-out':'cubic-bezier(.25,.46,.45,.94)','quad-in-out':'cubic-bezier(.455,.03,.515,.955)',
 'cubic-in':'cubic-bezier(.55,.055,.675,.19)','cubic-out':'cubic-bezier(.215,.61,.355,1)','cubic-in-out':'cubic-bezier(.645,.045,.355,1)',
 'quart-in':'cubic-bezier(.895,.03,.685,.22)','quart-out':'cubic-bezier(.165,.84,.44,1)','quart-in-out':'cubic-bezier(.77,0,.175,1)',
 'quint-in':'cubic-bezier(.755,.05,.855,.06)','quint-out':'cubic-bezier(.23,1,.32,1)','quint-in-out':'cubic-bezier(.86,0,.07,1)',
 'expo-in':'cubic-bezier(.95,.05,.795,.035)','expo-out':'cubic-bezier(.19,1,.22,1)','expo-in-out':'cubic-bezier(1,0,0,1)',
 'circ-in':'cubic-bezier(.6,.04,.98,.335)','circ-out':'cubic-bezier(.075,.82,.165,1)','circ-in-out':'cubic-bezier(.785,.135,.15,.86)',
 'back-in':'cubic-bezier(.6,-.28,.735,.045)','back-out':'cubic-bezier(.175,.885,.32,1.275)','back-in-out':'cubic-bezier(.68,-.55,.265,1.55)',
});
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
