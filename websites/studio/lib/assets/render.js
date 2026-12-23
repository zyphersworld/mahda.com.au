import {validateAsset,safeSource,safeHttps} from './catalog.js?v=b91df45';
const OBJECTS=new Set(['object-cube','object-orb','object-torus','object-prism']);
const ID=/^[a-z][a-z0-9-]{0,63}$/;
function make(doc,tag,cls,text){
 const node=doc.createElement(tag);
 if(cls)node.className=cls;
 if(text)node.textContent=text;
 return node;
}
function decorateObject(doc,id,record,target){
 const visual=make(doc,'div','asset-object-motion');
 visual.setAttribute('aria-hidden','true');
 if(typeof target==='string'&&ID.test(target)){
  visual.setAttribute('data-motion-id',target);visual.setAttribute('data-motion-object','');
 }
 const art=make(doc,'div','asset-object-art '+id);
 const sculpture=make(doc,'div','asset-sculpture');
 if(id==='object-cube'){
  for(const face of ['front','back','left','right','top','bottom'])sculpture.append(make(doc,'span','asset-cube-face asset-cube-'+face));
 }else if(id==='object-prism'){
  for(const face of ['front','right','back','left'])sculpture.append(make(doc,'span','asset-prism-face asset-prism-'+face));
 }else if(id==='object-torus'){
  sculpture.append(make(doc,'span','asset-torus-bright'),make(doc,'span','asset-torus-shadow'));
 } else {
  sculpture.append(make(doc,'span','asset-orb-surface'),make(doc,'span','asset-orb-orbit'));
 }
 art.append(sculpture);visual.append(art);
 return visual;
}
function unavailable(doc,label='Media unavailable. Add or restore the local source.'){
 return make(doc,'p','asset-unavailable',label);
}
function captionSource(result){return typeof result?.url==='string'&&/^\/media\/[A-Za-z0-9][A-Za-z0-9._/-]{0,200}\.vtt$/i.test(result.url)&&!result.url.includes('..')&&!result.url.includes('//')&&/^[a-z]{2,3}(?:-[a-zA-Z]{2,8})?$/.test(result.language??'')?result:null;}
function renderMedia(doc,record,resolveAsset){
 const figure=make(doc,'figure','asset-media');
 let resolved,src;
 if(typeof resolveAsset==='function'){
  try{resolved=resolveAsset(record.digest,record.assetId);src=safeSource(record.assetId,resolved,doc.location?.origin??'http://localhost');}catch{}
 }
 const type=record.assetId;
 if(!src)figure.append(unavailable(doc,type==='media-image'?'Image not available in this library.':'Owned media unavailable. Audio/video archive support is pending.'));
 else if(type==='media-image'){
  const image=make(doc,'img','asset-local-image');image.alt=record.alt;image.loading='lazy';image.decoding='async';image.src=src;
  image.addEventListener('error',()=>{if(image.parentNode===figure)image.replaceWith(unavailable(doc,'Image could not be loaded. '+record.alt));},{once:true});figure.append(image);
 }else if(type==='media-video'&&!captionSource(resolved?.captions)){
  // Caption asset storage is not part of the v1 profile. Deliberately withhold video from client output.
  figure.append(unavailable(doc,'Video playback requires a verified caption track. Transcript below.'));
 }else{
  const media=make(doc,type==='media-video'?'video':'audio','asset-local-media');
  media.controls=true;media.preload='none';media.autoplay=false;
  if(type==='media-video'){
   media.playsInline=true;const captions=captionSource(resolved.captions);const track=make(doc,'track');
   track.kind='captions';track.srclang=captions.language;track.label=captions.language;track.src=captions.url;track.default=true;media.append(track);
  }
  media.src=src;
  media.addEventListener('error',()=>{if(media.parentNode===figure)media.replaceWith(unavailable(doc,'Media could not be loaded.'));},{once:true});
  figure.append(media);
 }
 if(record.title||record.text||(!src&&type==='media-image')){
  const caption=make(doc,'figcaption','asset-caption');
  if(record.title)caption.append(make(doc,'strong','asset-caption-title',record.title));
  if(record.text)caption.append(make(doc,'p','asset-copy',record.text));
  if(!src&&type==='media-image')caption.append(make(doc,'p','asset-copy',record.alt));
  figure.append(caption);
 }
 return figure;
}
// Mount into an editor-owned empty specimen host. Layer content remains data-only.
// The wrapper owns layout; the child motion target has no author transform.
export function renderAsset(record,{document:doc=globalThis.document,resolveAsset,motionTarget,lowPower=false,allowNavigation=false}={}){
 const root=make(doc,'div','asset-specimen');
 const validation=validateAsset(record);
 if(!validation.ok){
  root.append(unavailable(doc,'This asset needs attention. '+validation.errors.join('; ')));
  return {element:root,setLowPower(){},destroy(){}};
 }
 let disposed=false,visible=true,power=lowPower===true,observer=null,mediaQuery=null;
 const win=doc.defaultView;
 function animate(){
  if(!disposed)root.dataset.motion=String(OBJECTS.has(record.assetId)&&record.motion===true&&!power&&visible&&!doc.hidden&&!mediaQuery?.matches);
 }
 if(OBJECTS.has(record.assetId)){
  root.classList.add('asset-object');
  root.append(decorateObject(doc,record.assetId,record,motionTarget));
  if(record.title)root.append(make(doc,'strong','asset-caption-title',record.title));
  if(record.text)root.append(make(doc,'p','asset-copy',record.text));
  if(record.motion){
   mediaQuery=win?.matchMedia?.('(prefers-reduced-motion: reduce)');
   mediaQuery?.addEventListener?.('change',animate);
   doc.addEventListener('visibilitychange',animate);
   if(win?.IntersectionObserver){
    observer=new win.IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting);animate();});observer.observe(root);
   }
  }
  animate();
 } else if(record.assetId.startsWith('media-')){
  root.classList.add('asset-media-shell');
  root.append(renderMedia(doc,record,resolveAsset));
 }else{
  const isQuote=['web-quote','web-pull'].includes(record.assetId);
  const panel=make(doc,isQuote?'blockquote':'div','asset-web '+record.assetId);
  if(isQuote){
   if(record.text)panel.append(make(doc,'p','asset-copy',record.text));
   if(record.title)panel.append(make(doc,'footer','asset-attribution',record.title));
  }else if(['web-gallery','web-folio','web-plans','web-links','web-steps'].includes(record.assetId)){
   panel.append(make(doc,'strong','asset-caption-title',record.title));
   const tiles=make(doc,record.assetId==='web-steps'?'ol':'ul','asset-tiles');
   for(const item of (record.text||'').split('|')){
    if(item.trim())tiles.append(make(doc,'li','asset-tile',item.trim()));
   }
   panel.append(tiles);
  }else if(['web-enquiry','web-signup'].includes(record.assetId)){
   // Local drafts only. No form action, storage or collection.
   panel.append(make(doc,'strong','asset-caption-title',record.title));
   const label=make(doc,'label','asset-draft',record.text||'Draft');
   const field=make(doc,record.assetId==='web-signup'?'input':'textarea');
   if(record.assetId==='web-signup')field.type='email';
   else field.rows=2;
   field.autocomplete='off';
   label.append(field);
   panel.append(label,make(doc,'small','','Draft only · not sent or saved'));
  }else if(record.assetId==='web-link'){
   const href=safeHttps(record.href);
   const heading=make(doc,allowNavigation?'a':'span','asset-link',record.title);
   if(allowNavigation){heading.href=href;heading.target='_blank';heading.rel='noopener noreferrer';heading.referrerPolicy='no-referrer';}
   else heading.setAttribute('aria-label',record.title+' (link preview)');
   panel.append(heading);
   if(record.text)panel.append(make(doc,'p','asset-copy',record.text));
  }else{
   if(record.title)panel.append(make(doc,'strong','asset-caption-title',record.title));
   if(record.text)panel.append(make(doc,'p','asset-copy',record.text));
  }
  root.append(panel);
 }
 return {element:root,
  setLowPower(value){power=value===true;animate();},
  destroy(){if(disposed)return;disposed=true;root.dataset.motion='false';observer?.disconnect();
   mediaQuery?.removeEventListener?.('change',animate);doc.removeEventListener('visibilitychange',animate);
   for(const media of root.querySelectorAll('audio,video'))media.pause();
  }
 };
}
export function mountAsset(host,record,options={}){
 const controller=renderAsset(record,{...options,document:host.ownerDocument});
 host.replaceChildren(controller.element);
 return {...controller,destroy(){controller.destroy();if(controller.element.parentNode===host)controller.element.remove();}};
}
