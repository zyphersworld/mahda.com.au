// Static catalog: data only. No imported HTML, arbitrary CSS, shader source or embed URL.
const records=[
 ['object-cube','Prism cube','objects','A six-sided rotating dimensional cube'],
 ['object-orb','Glass planet','objects','A shaded dimensional sphere'],
 ['object-torus','Solar ring','objects','A luminous orbital ring'],
 ['object-prism','Crystal prism','objects','A four-faced geometric crystal'],
 ['web-callout','Callout','web','A labelled note or announcement'],
 ['web-quote','Quotation','web','A quote and its attribution'],
 ['web-card','Feature card','web','A heading with supporting copy'],
 ['web-link','Link card','web','An explicit HTTPS link; never an embedded external page'],
 ['web-profile','Profile card','web','Profile card with editable text'],
 ['web-feature','Split card','web','Split card with editable text'],
 ['web-banner','Ribbon banner','web','Ribbon banner with editable text'],
 ['web-event','Event banner','web','Event banner with editable text'],
 ['web-gallery','Tile gallery','web','Tile gallery with editable text'],
 ['web-folio','Portfolio grid','web','Portfolio grid with editable text'],
 ['web-pull','Pull quote','web','Pull quote with editable text'],
 ['web-price','Price panel','web','Price panel with editable text'],
 ['web-plans','Plan comparison','web','Plan comparison with editable text'],
 ['web-enquiry','Enquiry draft','web','Enquiry draft with editable text'],
 ['web-signup','Email draft','web','Email draft with editable text'],
 ['web-footer','Contact footer','web','Contact footer with editable text'],
 ['web-links','Footer columns','web','Footer columns with editable text'],
 ['web-rule','Line divider','web','Line divider with editable text'],
 ['web-dots','Dot divider','web','Dot divider with editable text'],
 ['web-steps','Process steps','web','Process steps with editable text'],
 ['media-image','Image','media','A local digest-addressed raster with alt text'],
 ['media-audio','Audio','media','Owned audio with native controls and transcript. SING import pending'],
 ['media-video','Video','media','Owned video with native controls and transcript. SING import and captions pending']
];
export const ASSET_IDS=Object.freeze(records.map(([id])=>id));
export function listAssets(category){
 return records.filter(r=>category===undefined||r[2]===category).map(([id,label,category,description])=>({id,label,category,description, portable:!['media-audio','media-video'].includes(id)}));
}
const isObject=id=>id.startsWith('object-');
const isMedia=id=>id.startsWith('media-');
const max={title:300,alt:300,text:1200,href:2048,digest:64};
export const DIGEST=/^[a-f0-9]{64}$/;
export function safeHttps(value){
 if(typeof value!=='string'||!value.startsWith('https://')||value.length>2048||/[\s\\]/.test(value))return null;
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!!url.hostname?url.href:null;}catch{return null;}
}
const props=['kind','assetId','title','text','alt','href','digest','motion'];
export function validateAsset(record){
 const errors=[];
 if(!record||typeof record!=='object'||Array.isArray(record))return {ok:false,errors:['Asset must be an object']};
 for(const k of Object.keys(record))if(!props.includes(k))errors.push('Unknown asset field: '+k);
 const id=record.assetId;
 if(record.kind!=='asset'||typeof id!=='string'||!ASSET_IDS.includes(id))return {ok:false,errors:[...errors,'Unknown asset kind or ID']};
 for(const [key,limit] of Object.entries(max))if(Object.hasOwn(record,key)&&(typeof record[key]!=='string'||record[key].length>limit))errors.push('Invalid '+key);
 if(Object.hasOwn(record,'motion')&&(!isObject(id)||typeof record.motion!=='boolean'))errors.push('Motion is boolean for decorative objects only');
 if(id==='web-link'){
  if(!safeHttps(record.href))errors.push('A valid HTTPS link is required');
  if(typeof record.title!=='string'||!record.title.trim())errors.push('Link title is required');
 }else if(Object.hasOwn(record,'href'))errors.push('Only link cards accept an outgoing link');
 if(isMedia(id)){
  if(typeof record.digest!=='string'||!DIGEST.test(record.digest))errors.push('A local asset SHA-256 digest is required');
  if(id==='media-image'&&(typeof record.alt!=='string'||!record.alt.trim()))errors.push('Image alt text is required');
  if(id!=='media-image'&&(typeof record.title!=='string'||!record.title.trim()||typeof record.text!=='string'||!record.text.trim()))errors.push('Title and transcript/description required for audio or video');
 }else if(Object.hasOwn(record,'digest'))errors.push('Only media objects accept a digest');
 if(id!=='media-image'&&Object.hasOwn(record,'alt'))errors.push('Alt is for image media only');
 return {ok:!errors.length,errors};
}
// Resolver is supplied by the trusted document/editor, never by the imported layer.
// It returns same-origin static asset paths (or validated raster data URLs) and MIME.
// Same-origin object URLs are accepted only for validated raster editor previews;
// the public client output remains an approved static local path. No remote loads.
export const MEDIA_MIME=Object.freeze({
 'media-image':['image/png','image/jpeg','image/webp'],
 'media-audio':['audio/mpeg','audio/ogg','audio/wav','audio/webm'],
 'media-video':['video/mp4','video/webm','video/ogg'],
});
export function safeSource(id,result,origin){
 if(!result||typeof result!=='object'||typeof result.url!=='string'||!MEDIA_MIME[id]?.includes(result.mime))return null;
 const src=result.url;
 if(id==='media-image'&&src.startsWith('blob:')){
  try{
   const expectedOrigin=new URL(origin).origin,url=new URL(src),prefix='blob:'+expectedOrigin+'/';
   if(!['https:','http:'].includes(new URL(origin).protocol)||url.protocol!=='blob:'||url.origin!==expectedOrigin||!src.startsWith(prefix))return null;
   // URL.createObjectURL() creates an opaque UUID; never accept arbitrary paths,
   // credentials, query tokens, fragments or an external/opaque blob origin.
   return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(src.slice(prefix.length))?src:null;
  }catch{return null;}
 }
 if(id==='media-image'&&src.startsWith('data:')){
  const prefix='data:'+result.mime+';base64,';
  if(src.startsWith(prefix)&&src.length<=7_000_128&&/^[A-Za-z0-9+/]+={0,2}$/.test(src.slice(prefix.length)))return src;
  return null;
 }
 // An approved resolver can provide a local public /images or /media path only.
 // Do not accept query tokens, fragments, traversal, percent escapes, or protocol-relative URLs.
 if(!/^\/(images|media)\/[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$/.test(src)||src.includes('..')||src.includes('//'))return null;
 const ext=src.toLowerCase().split('.').pop(), expected={
  'image/png':['png'],'image/jpeg':['jpg','jpeg'],'image/webp':['webp'],
  'audio/mpeg':['mp3'],'audio/ogg':['ogg','oga'],'audio/wav':['wav'],'audio/webm':['webm'],
  'video/mp4':['mp4'],'video/webm':['webm'],'video/ogg':['ogv','ogg'],
 };
 if(!expected[result.mime]?.includes(ext))return null;
 try {const url=new URL(src,origin);return url.origin===new URL(origin).origin?url.pathname:null;}catch{return null;}
}
