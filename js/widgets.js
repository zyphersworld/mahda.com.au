/* ==========================================================================
   mahda.com.au — depth layer
   --------------------------------------------------------------------------
   <m-widget kind="…">  is a plain HTML element that can sit anywhere in the
   page (including inside pages.json bodies). Each one owns a tiny three.js
   scene. Its own children are the fallback: they stay visible until the 3D
   version is ready, and they stay put if WebGL is not available.

   One shared, off-screen WebGL renderer draws every widget's scene and copies
   the pixels into the widget's own 2D canvas, so the page keeps a single GL
   context and the widgets scroll natively like any other element.

   A second, fixed renderer draws the ember field behind the page.

   Kinds:  crest  (knotwork in the masthead)
           rune   (medallion carrying a plaque's glyph — attr glyph="…")
           orion  (crystal constellation for Krystal Orion)
           vinyl  (record with a label image — attr label="url", spins faster
                   while the element has the `playing` attribute)

   Reduced motion: every scene draws one still frame; nothing moves.
   No WebGL / save-data: three.js is never downloaded.
   ========================================================================== */

const RM = matchMedia('(prefers-reduced-motion: reduce)');
const FINE = matchMedia('(hover: hover) and (pointer: fine)');
const root = document.documentElement;

/* ---------- capability check (cheap, done once) ---------- */
function canWebGL(){
  try{
    const c=document.createElement('canvas');
    const g=c.getContext('webgl2')||c.getContext('webgl');
    if(!g)return false;
    const lose=g.getExtension('WEBGL_lose_context');if(lose)lose.loseContext();
    return true;
  }catch(e){return false;}
}
const saveData = !!(navigator.connection && navigator.connection.saveData);
const GL_OK = canWebGL();
root.classList.toggle('no-webgl', !GL_OK);

/* ---------- shared pointer (normalised -1..1), smoothed per frame ---------- */
const pointer={x:0,y:0,sx:0,sy:0};
addEventListener('pointermove',e=>{
  pointer.x=(e.clientX/innerWidth)*2-1;
  pointer.y=-((e.clientY/innerHeight)*2-1);
},{passive:true});

/* ---------- theme colours, read from the livery's CSS variables ---------- */
const probe=document.createElement('canvas').getContext('2d');
function cssColor(name,fallback){
  const v=getComputedStyle(root).getPropertyValue(name).trim();
  if(!v)return fallback;
  probe.fillStyle='#000';probe.fillStyle=v;
  const f=probe.fillStyle; // normalised to #rrggbb or rgba()
  if(f[0]==='#')return f;
  const m=f.match(/[\d.]+/g);
  if(!m)return fallback;
  return '#'+m.slice(0,3).map(n=>(+n|0).toString(16).padStart(2,'0')).join('');
}
function lum(hex){const n=parseInt(hex.slice(1),16);return(((n>>16)&255)*.299+((n>>8)&255)*.587+(n&255)*.114)/255;}
function readTheme(){
  const t={
    gold:cssColor('--gold','#e0a03c'),
    goldDim:cssColor('--gold-dim','#8a6a30'),
    rubric:cssColor('--rubric','#c0392b'),
    ink:cssColor('--ink','#eae0cc'),
    azure:cssColor('--azure','#6aa8d8'),
    amethyst:cssColor('--amethyst','#9a7ad8'),
    leaf:cssColor('--leaf','#1a1d20'),
  };
  t.light=lum(t.leaf)>0.55;
  return t;
}
let THEME=readTheme();

/* ==========================================================================
   Tilt + glare on the plaques, scroll depth on the masthead.
   CSS-only effects driven by a few custom properties; no WebGL needed.
   ========================================================================== */
function wireTilt(){
  if(!FINE.matches||RM.matches)return;
  document.addEventListener('pointermove',e=>{
    const p=e.target.closest&&e.target.closest('.plaque');
    if(!p)return;
    const r=p.getBoundingClientRect();
    const x=(e.clientX-r.left)/r.width, y=(e.clientY-r.top)/r.height;
    p.style.setProperty('--rx',((0.5-y)*9).toFixed(2)+'deg');
    p.style.setProperty('--ry',((x-0.5)*11).toFixed(2)+'deg');
    p.style.setProperty('--gx',(x*100).toFixed(1)+'%');
    p.style.setProperty('--gy',(y*100).toFixed(1)+'%');
    p.classList.add('tilt');
  },{passive:true});
  document.addEventListener('pointerout',e=>{
    const p=e.target.closest&&e.target.closest('.plaque');
    if(p&&!p.contains(e.relatedTarget)){p.classList.remove('tilt');p.style.removeProperty('--rx');p.style.removeProperty('--ry');}
  },{passive:true});
}
wireTilt();

let scrollY0=scrollY, scrollTick=false;
function onScroll(){
  scrollY0=scrollY;
  if(scrollTick)return;scrollTick=true;
  requestAnimationFrame(()=>{scrollTick=false;root.style.setProperty('--sy',Math.min(scrollY0,1200).toFixed(0));});
}
if(!RM.matches){addEventListener('scroll',onScroll,{passive:true});onScroll();}

/* ==========================================================================
   The element itself. Defined straight away so fallbacks lay out normally;
   the 3D engine attaches later, once three.js has loaded.
   ========================================================================== */
const live=new Set();
let engine=null;
class MWidget extends HTMLElement{
  connectedCallback(){live.add(this);if(engine)engine.attach(this);}
  disconnectedCallback(){live.delete(this);if(engine)engine.detach(this);}
  static get observedAttributes(){return['playing','glyph'];}
  attributeChangedCallback(){if(this._w)this._w.dirty=true;}
}
if(!customElements.get('m-widget'))customElements.define('m-widget',MWidget);

/* ==========================================================================
   Engine — loaded only where WebGL works.
   ========================================================================== */
async function boot(){
  if(!GL_OK)return;
  let T;
  try{T=await import('./vendor/three-lite.js');}catch(e){return;}

  const DPR=Math.min(devicePixelRatio||1,2);

  /* ---------- matcaps: a lit sphere painted on a canvas, tinted per livery.
     MeshMatcapMaterial needs no lights, so this is cheap metal. ---------- */
  const mcCache=new Map();
  function rgb(hex,k,add=0){
    const n=parseInt(hex.slice(1),16);
    const c=[(n>>16)&255,(n>>8)&255,n&255].map(v=>Math.max(0,Math.min(255,Math.round(v*k+add))));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  function matcap(hex,glossy=1){
    const key=hex+glossy;if(mcCache.has(key))return mcCache.get(key);
    const s=256,c=document.createElement('canvas');c.width=c.height=s;
    const g=c.getContext('2d');
    let gr=g.createRadialGradient(s*.36,s*.30,s*.02,s*.5,s*.5,s*.52);
    gr.addColorStop(0,rgb(hex,1.7,40));gr.addColorStop(.28,rgb(hex,1.15));
    gr.addColorStop(.72,rgb(hex,.42));gr.addColorStop(1,rgb(hex,.12));
    g.fillStyle=gr;g.fillRect(0,0,s,s);
    // rim bounce from below-right
    gr=g.createRadialGradient(s*.72,s*.82,s*.05,s*.72,s*.82,s*.42);
    gr.addColorStop(0,rgb(hex,1.1,10).replace('rgb','rgba').replace(')',',.55)'));gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr;g.fillRect(0,0,s,s);
    // tight specular
    gr=g.createRadialGradient(s*.33,s*.27,0,s*.33,s*.27,s*.12*glossy);
    gr.addColorStop(0,'rgba(255,255,255,.95)');gr.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=gr;g.fillRect(0,0,s,s);
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
    mcCache.set(key,t);return t;
  }
  // engraved glyph: the livery's metal, darkened right down
  function engrave(){const n=parseInt(THEME.gold.slice(1),16);return '#'+[(n>>16)&255,(n>>8)&255,n&255].map(v=>Math.round(v*.22).toString(16).padStart(2,'0')).join('');}
  function flushMatcaps(){mcCache.forEach(t=>t.dispose());mcCache.clear();}

  /* ---------- the shared renderer (never in the DOM) ---------- */
  const glc=document.createElement('canvas');
  let gl;
  try{
    gl=new T.WebGLRenderer({canvas:glc,antialias:true,alpha:true,powerPreference:'low-power'});
  }catch(e){return;}
  gl.setPixelRatio(1);
  gl.setClearColor(0x000000,0);
  let GW=1,GH=1;
  function ensure(w,h){
    if(w<=GW&&h<=GH)return;
    GW=Math.max(GW,w);GH=Math.max(GH,h);
    gl.setSize(GW,GH,false);
  }

  /* ---------- scene builders ---------- */
  const KINDS={

    crest(el){
      const scene=new T.Scene(), cam=new T.PerspectiveCamera(32,1,.1,50);cam.position.z=6.2;
      const mat=new T.MeshMatcapMaterial({matcap:matcap(THEME.gold)});
      const knot=new T.Mesh(new T.TorusKnotGeometry(1,.3,180,22,2,3),mat);
      const ringMat=new T.MeshMatcapMaterial({matcap:matcap(THEME.goldDim,.7)});
      const ring=new T.Mesh(new T.TorusGeometry(1.75,.045,10,120),ringMat);
      scene.add(knot,ring);
      return{scene,cam,
        loop:true,
        update(t){
          knot.rotation.set(.5+Math.sin(t*.3)*.15+pointer.sy*.25, t*.45+pointer.sx*.4, 0);
          ring.rotation.set(1.2+pointer.sy*.2,0,t*.2);
        },
        retheme(){mat.matcap=matcap(THEME.gold);ringMat.matcap=matcap(THEME.goldDim,.7);},
      };
    },

    rune(el){
      const scene=new T.Scene(), cam=new T.PerspectiveCamera(30,1,.1,50);cam.position.z=4.4;
      const grp=new T.Group();scene.add(grp);
      const coinMat=new T.MeshMatcapMaterial({matcap:matcap(THEME.gold,.8)});
      const coin=new T.Mesh(new T.CylinderGeometry(1,1,.2,56),coinMat);
      coin.rotation.x=Math.PI/2;grp.add(coin);
      const rimMat=new T.MeshMatcapMaterial({matcap:matcap(THEME.goldDim,.6)});
      const rim=new T.Mesh(new T.TorusGeometry(1,.075,10,64),rimMat);grp.add(rim);
      // glyph, engraved: a dark plate cut out by an alpha map of the character
      const gc=document.createElement('canvas');gc.width=gc.height=128;
      const gx=gc.getContext('2d');
      const glyphTex=new T.CanvasTexture(gc);
      function drawGlyph(){
        const ch=(el.getAttribute('glyph')||'❈')+'︎';
        gx.clearRect(0,0,128,128);gx.fillStyle='#fff';gx.textAlign='center';gx.textBaseline='middle';
        gx.font='96px "Segoe UI Symbol","Noto Sans Symbols 2","Noto Sans Symbols","DejaVu Sans","Apple Symbols",serif';
        gx.strokeStyle='#fff';gx.lineWidth=3;gx.strokeText(ch,64,68);gx.fillText(ch,64,68);glyphTex.needsUpdate=true;
      }
      drawGlyph();
      const glyphMat=new T.MeshMatcapMaterial({matcap:matcap(engrave(),.5),alphaMap:glyphTex,transparent:true});
      const glyph=new T.Mesh(new T.PlaneGeometry(1.6,1.6),glyphMat);glyph.position.z=.105;grp.add(glyph);
      const back=new T.Mesh(new T.PlaneGeometry(1.6,1.6),glyphMat);back.position.z=-.105;back.rotation.y=Math.PI;grp.add(back);

      // hover target: the plaque that holds this widget, or the widget itself
      const host=el.closest('.plaque')||el;
      let hot=false, spin=0, rest=0;
      const on=()=>{hot=true;w.dirty=true;}, off=()=>{hot=false;rest=Math.ceil(spin/(Math.PI*2)-.15)*Math.PI*2;w.dirty=true;};
      host.addEventListener('pointerenter',on);host.addEventListener('pointerleave',off);
      host.addEventListener('focusin',on);host.addEventListener('focusout',off);
      const w={scene,cam,
        loop:false,
        active(){return hot||Math.abs(spin-rest)>.002;},
        update(t,dt){
          if(hot){spin+=dt*4.2;rest=spin;}
          else{spin+=(rest-spin)*Math.min(1,dt*7);}
          grp.rotation.set(-.18,.32+spin,0);
        },
        retheme(){coinMat.matcap=matcap(THEME.gold,.8);rimMat.matcap=matcap(THEME.goldDim,.6);glyphMat.matcap=matcap(engrave(),.5);drawGlyph();},
        dispose(){host.removeEventListener('pointerenter',on);host.removeEventListener('pointerleave',off);host.removeEventListener('focusin',on);host.removeEventListener('focusout',off);},
      };
      return w;
    },

    orion(el){
      const scene=new T.Scene(), cam=new T.PerspectiveCamera(34,2,.1,80);cam.position.z=9;
      const grp=new T.Group();scene.add(grp);
      // Orion, roughly as seen from the southern sky turned upright.
      // [x, y, size]  size ≈ brightness
      const STARS=[
        [-1.25, 1.45,.34], // Betelgeuse
        [ 1.10, 1.25,.26], // Bellatrix
        [-.05, 2.05,.16],  // Meissa
        [-.42,-.10,.22],   // Alnitak
        [ 0.00, 0.00,.24], // Alnilam
        [ .40, .14,.21],   // Mintaka
        [-.95,-1.62,.22],  // Saiph
        [ 1.25,-1.42,.36], // Rigel
      ];
      const LINKS=[[2,0],[2,1],[0,3],[1,5],[3,4],[4,5],[3,6],[5,7]];
      const crystalMat=new T.MeshMatcapMaterial({matcap:matcap(THEME.azure,1.2),transparent:true,opacity:.95});
      const coreMat=new T.MeshMatcapMaterial({matcap:matcap(THEME.amethyst,1)});
      const geo=new T.OctahedronGeometry(1,0);
      const crystals=STARS.map(([x,y,s],i)=>{
        const m=new T.Mesh(geo,i%3===0?coreMat:crystalMat);
        m.position.set(x*1.6,y*1.15,(i%2?-.4:.3));m.scale.set(s*1.25,s*2,s*1.25);
        m.userData.spin=.4+((i*37)%10)/14;grp.add(m);return m;
      });
      const lp=new Float32Array(LINKS.length*6);
      LINKS.forEach(([a,b],i)=>{const A=crystals[a].position,B=crystals[b].position;lp.set([A.x,A.y,A.z,B.x,B.y,B.z],i*6);});
      const lg=new T.BufferGeometry();lg.setAttribute('position',new T.BufferAttribute(lp,3));
      const lineMat=new T.LineBasicMaterial({color:new T.Color(THEME.gold),transparent:true,opacity:.5});
      grp.add(new T.LineSegments(lg,lineMat));
      // faint star dust behind
      const N=260,dp=new Float32Array(N*3);
      for(let i=0;i<N;i++){dp[i*3]=(Math.random()-.5)*16;dp[i*3+1]=(Math.random()-.5)*7;dp[i*3+2]=-2-Math.random()*6;}
      const dg=new T.BufferGeometry();dg.setAttribute('position',new T.BufferAttribute(dp,3));
      const dustMat=new T.PointsMaterial({color:new T.Color(THEME.ink),size:.045,transparent:true,opacity:.55,sizeAttenuation:true});
      scene.add(new T.Points(dg,dustMat));
      return{scene,cam,loop:true,
        fit(aspect){cam.position.z=aspect<1.4?12:9;},
        update(t){
          crystals.forEach(m=>{m.rotation.y=t*m.userData.spin;m.rotation.x=Math.sin(t*.5+m.userData.spin)*.25;});
          grp.rotation.y=Math.sin(t*.18)*.35+pointer.sx*.35;
          grp.rotation.x=pointer.sy*.18;
          lineMat.opacity=.3+.12*Math.sin(t*1.3);
        },
        retheme(){crystalMat.matcap=matcap(THEME.azure,1.2);coreMat.matcap=matcap(THEME.amethyst,1);lineMat.color.set(THEME.gold);dustMat.color.set(THEME.ink);},
      };
    },

    vinyl(el){
      const scene=new T.Scene(), cam=new T.PerspectiveCamera(30,1.4,.1,50);cam.position.set(0,2.6,3.6);cam.lookAt(0,-.15,0);
      const disc=new T.Group();scene.add(disc);
      // grooves
      const gc=document.createElement('canvas');gc.width=gc.height=512;const g=gc.getContext('2d');
      g.fillStyle='#0b0b0d';g.fillRect(0,0,512,512);
      for(let r=250;r>70;r-=2.2){g.strokeStyle=`rgba(255,255,255,${.025+Math.random()*.045})`;g.lineWidth=1;g.beginPath();g.arc(256,256,r,0,Math.PI*2);g.stroke();}
      const sheen=g.createLinearGradient(0,0,512,512);
      sheen.addColorStop(.35,'rgba(255,255,255,0)');sheen.addColorStop(.5,'rgba(255,255,255,.10)');sheen.addColorStop(.65,'rgba(255,255,255,0)');
      g.fillStyle=sheen;g.fillRect(0,0,512,512);
      const grooveTex=new T.CanvasTexture(gc);grooveTex.colorSpace=T.SRGBColorSpace;
      const topMat=new T.MeshBasicMaterial({map:grooveTex});
      const edgeMat=new T.MeshMatcapMaterial({matcap:matcap('#2a2a30',.6)});
      const rec=new T.Mesh(new T.CylinderGeometry(1.25,1.25,.05,80),[edgeMat,topMat,edgeMat]);
      disc.add(rec);
      // label
      const labelMat=new T.MeshBasicMaterial({color:0x222226});
      const img=new Image();img.decoding='async';
      img.onload=()=>{const tx=new T.CanvasTexture(img);tx.colorSpace=T.SRGBColorSpace;labelMat.map=tx;labelMat.color.set(0xffffff);labelMat.needsUpdate=true;w.dirty=true;};
      img.src=el.getAttribute('label')||'images/ep_cd_cover_FRONT_sm.png';
      const label=new T.Mesh(new T.CircleGeometry(.44,48),labelMat);
      label.rotation.x=-Math.PI/2;label.position.y=.027;disc.add(label);
      const spindle=new T.Mesh(new T.CylinderGeometry(.03,.03,.12,12),new T.MeshMatcapMaterial({matcap:matcap('#c8c8d0')}));disc.add(spindle);
      // platter rim in the livery's metal
      const rimMat=new T.MeshMatcapMaterial({matcap:matcap(THEME.gold,.7)});
      const rim=new T.Mesh(new T.TorusGeometry(1.33,.05,10,90),rimMat);rim.rotation.x=Math.PI/2;rim.position.y=-.03;scene.add(rim);
      let a=0,v=.25;
      const w={scene,cam,loop:true,
        update(t,dt){
          const target=el.hasAttribute('playing')?3.49:.25; // 33⅓ rpm ≈ 3.49 rad/s
          v+=(target-v)*Math.min(1,dt*1.5);a+=v*dt;disc.rotation.y=-a;
          scene.rotation.z=pointer.sx*.05;scene.rotation.x=pointer.sy*.04;
        },
        retheme(){rimMat.matcap=matcap(THEME.gold,.7);},
      };
      return w;
    },
  };

  /* ---------- per-widget wiring ---------- */
  const io=new IntersectionObserver(es=>es.forEach(e=>{const w=e.target._w;if(w){w.visible=e.isIntersecting;if(w.visible){w.dirty=true;kick();}}}),{rootMargin:'120px'});
  const ro=new ResizeObserver(es=>es.forEach(e=>{const w=e.target._w;if(w)size(e.target,w);}));
  function size(el,w){
    const r=el.getBoundingClientRect();
    const cw=Math.max(1,Math.round(r.width*DPR)), ch=Math.max(1,Math.round(r.height*DPR));
    if(cw===w.cw&&ch===w.ch)return;
    w.cw=cw;w.ch=ch;w.canvas.width=cw;w.canvas.height=ch;
    w.cam.aspect=cw/ch;if(w.fit)w.fit(cw/ch);w.cam.updateProjectionMatrix();
    ensure(cw,ch);w.dirty=true;kick();
  }
  function attach(el){
    if(el._w)return;
    const make=KINDS[el.getAttribute('kind')];if(!make)return;
    let w;
    try{w=make(el);}catch(e){console.warn('widget',e);return;}
    w.canvas=document.createElement('canvas');w.canvas.className='mw-canvas';w.canvas.setAttribute('aria-hidden','true');
    w.ctx=w.canvas.getContext('2d');
    w.visible=false;w.dirty=true;w.t0=performance.now()/1000-Math.random()*20;
    el._w=w;el.appendChild(w.canvas);
    size(el,w);io.observe(el);ro.observe(el);
    // show the 3D version once its first frame is drawn
    w.reveal=()=>el.classList.add('live');
    kick();
  }
  function detach(el){
    const w=el._w;if(!w)return;
    io.unobserve(el);ro.unobserve(el);
    if(w.dispose)w.dispose();
    w.scene.traverse(o=>{if(o.geometry)o.geometry.dispose();});
    w.canvas.remove();el.classList.remove('live');el._w=null;
  }
  function draw(w,t,dt){
    w.update(t-w.t0,dt);
    gl.setViewport(0,0,w.cw,w.ch);gl.setScissor(0,0,w.cw,w.ch);gl.setScissorTest(true);
    gl.clear();gl.render(w.scene,w.cam);
    w.ctx.clearRect(0,0,w.cw,w.ch);
    w.ctx.drawImage(glc,0,GH-w.ch,w.cw,w.ch,0,0,w.cw,w.ch);
    if(w.reveal){w.reveal();w.reveal=null;}
  }

  /* ---------- theme changes: recolour every scene ---------- */
  new MutationObserver(()=>{
    THEME=readTheme();flushMatcaps();
    live.forEach(el=>{const w=el._w;if(w){w.retheme&&w.retheme();w.dirty=true;}});
    if(bg)bg.retheme();
    kick();
  }).observe(root,{attributes:true,attributeFilter:['data-theme']});

  /* ======================================================================
     Background: a deep field of embers, coloured by the livery. It moves
     with scroll and pointer at different rates by depth, and dollies
     forward on every page turn.
     ====================================================================== */
  let bg=null;
  const lowEnd=(navigator.hardwareConcurrency||4)<=2;
  if(!saveData&&!lowEnd){
    try{bg=makeBackground();}catch(e){bg=null;}
  }
  function makeBackground(){
    const cv=document.createElement('canvas');cv.id='depthField';cv.setAttribute('aria-hidden','true');
    document.body.prepend(cv);
    const r=new T.WebGLRenderer({canvas:cv,antialias:false,alpha:true,powerPreference:'low-power'});
    const BDPR=Math.min(devicePixelRatio||1,1.25);
    r.setPixelRatio(BDPR);r.setClearColor(0,0);
    const scene=new T.Scene(), cam=new T.PerspectiveCamera(60,1,.1,120);
    const N=innerWidth<700?520:1100;
    const pos=new Float32Array(N*3), seed=new Float32Array(N);
    for(let i=0;i<N;i++){pos[i*3]=(Math.random()-.5)*70;pos[i*3+1]=(Math.random()-.5)*80;pos[i*3+2]=-Math.random()*62;seed[i]=Math.random();}
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.setAttribute('aSeed',new T.BufferAttribute(seed,1));
    const U={uTime:{value:0},uScroll:{value:0},uDolly:{value:0},uPx:{value:BDPR},uPointer:{value:new T.Vector3()},
      uA:{value:new T.Color()},uB:{value:new T.Color()},uOpacity:{value:1}};
    const mat=new T.ShaderMaterial({uniforms:U,transparent:true,depthWrite:false,
      vertexShader:`
        attribute float aSeed;
        uniform float uTime,uScroll,uDolly,uPx; uniform vec3 uPointer;
        varying float vA; varying float vS;
        void main(){
          vec3 p=position;
          float near=clamp((p.z+62.0)/62.0,0.0,1.0);
          p.z=mod(p.z+uDolly+62.0,62.0)-62.0;
          p.y=mod(p.y+uScroll*(0.004+0.03*near)+uTime*(0.08+0.25*aSeed)+40.0,80.0)-40.0;
          p.x+=sin(uTime*0.21+aSeed*6.283)*0.7+uPointer.x*(0.4+2.2*near);
          p.y+=uPointer.y*(0.3+1.4*near);
          vec4 mv=modelViewMatrix*vec4(p,1.0);
          gl_Position=projectionMatrix*mv;
          float d=-mv.z;
          gl_PointSize=uPx*(1.6+aSeed*3.0)*(26.0/max(d,1.0));
          float tw=0.55+0.45*sin(uTime*(0.7+aSeed*1.9)+aSeed*40.0);
          vA=tw*smoothstep(1.0,6.0,d)*(1.0-smoothstep(38.0,62.0,d));
          vS=aSeed;
        }`,
      fragmentShader:`
        uniform vec3 uA,uB; uniform float uOpacity;
        varying float vA; varying float vS;
        void main(){
          vec2 c=gl_PointCoord-0.5; float a=smoothstep(0.5,0.0,length(c)); a*=a;
          gl_FragColor=vec4(mix(uA,uB,step(0.78,vS)),a*vA*uOpacity);
        }`});
    const pts=new T.Points(geo,mat);pts.frustumCulled=false;scene.add(pts);
    function retheme(){
      if(THEME.light){mat.blending=T.NormalBlending;U.uA.value.set(THEME.goldDim);U.uB.value.set(THEME.rubric);U.uOpacity.value=.45;}
      else{mat.blending=T.AdditiveBlending;U.uA.value.set(THEME.gold);U.uB.value.set(THEME.rubric);U.uOpacity.value=.85;}
      mat.needsUpdate=true;
    }
    retheme();
    function resize(){r.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();}
    resize();addEventListener('resize',resize,{passive:true});
    let dolly=0,dollyV=0;
    addEventListener('hashchange',()=>{dollyV+=RM.matches?0:14;kick();});
    return{retheme,
      frame(t,dt){
        dollyV*=Math.pow(.08,dt);dolly+=dollyV*dt;
        U.uTime.value=t;U.uScroll.value=scrollY;U.uDolly.value=dolly;
        U.uPointer.value.set(pointer.sx,pointer.sy,0);
        r.render(scene,cam);
      },
      busy(){return Math.abs(dollyV)>.01;},
    };
  }

  /* ---------- the loop ---------- */
  let raf=0,last=performance.now()/1000;
  function kick(){if(!raf)raf=requestAnimationFrame(tick);}
  function tick(nowMs){
    raf=0;
    const now=nowMs/1000, dt=Math.min(.05,now-last);last=now;
    const still=RM.matches;
    pointer.sx+=(pointer.x-pointer.sx)*Math.min(1,dt*3);pointer.sy+=(pointer.y-pointer.sy)*Math.min(1,dt*3);
    let more=false;
    live.forEach(el=>{
      const w=el._w;if(!w||!w.visible||!w.cw)return;
      const moving=!still&&(w.loop||(w.active&&w.active()));
      if(moving||w.dirty){draw(w,still?(w.t0+2):now,still?0:dt);w.dirty=false;}
      if(moving)more=true;
    });
    if(bg&&(!still||bg.needsFirst!==false)){bg.frame(still?3:now,dt);bg.needsFirst=false;if(!still)more=true;}
    if(more&&!document.hidden)raf=requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){last=performance.now()/1000;kick();}});
  addEventListener('scroll',kick,{passive:true});
  addEventListener('pointermove',kick,{passive:true});
  RM.addEventListener&&RM.addEventListener('change',()=>{live.forEach(el=>{if(el._w)el._w.dirty=true;});if(bg)bg.needsFirst=true;kick();});

  engine={attach,detach};
  live.forEach(attach);
  root.classList.add('depth-on');
}

/* Load three.js only after the page has settled. */
function later(fn){
  const go=()=>('requestIdleCallback' in window)?requestIdleCallback(fn,{timeout:1500}):setTimeout(fn,200);
  if(document.readyState==='complete')go();else addEventListener('load',go,{once:true});
}
later(boot);
