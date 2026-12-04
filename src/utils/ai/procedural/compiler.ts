import { brushPath } from '../../brushPath';

// Independent experimental protocol: never persisted in native editor documents.
export const PROCEDURAL_PROMPT = `Return compact JSON only: {"version":1,"duration":3,"parts":[...]}. Each part: id (unique), kind (group|ellipse|rect|triangle|curve), box:[cx,cy,w,h], fill:hex or none, optional parent:id. Box center and size are FRACTIONS OF PARENT width/height; root parent is the 640x480 canvas. Use large coherent silhouettes then smaller features. Children inherit parent motion. Later siblings paint on top; optional z sorts siblings. group is an invisible layout box.
Optional align:[left|center|right,top|middle|bottom] places within parent with margin .04; box cx/cy used otherwise. angle degrees, scale uniform, pivot:[u,v] local fractions (default .5,.5). curve points:[[u,v],...] in its own 0..1 box; smooth:true uses rounded brush curves; closed:true fills, open curves need stroke:hex and sw (width fraction of shorter box side, default .02).
Symmetry: {id,mirrorOf:otherId,axis:x|y} reflects a LEAF part across its parent's center; copies geometry/paint, no motion/children. Optional fill/stroke/motion overrides. No duplicated coordinates needed.
Motion only on requested part: motion:[[t,dx,dy,angle,scale],...] with t 0..1 over duration, dx/dy fractions of parent; first [0,0,0,0,1], last t=1. Pivot governs local rotation/scale. Keep main object still when only a part moves. Use 2-4 keys, no motion for static parts. Max 24 parts, 3 hierarchy levels, 16 curve points, 8 keys; duration .1..10s. Keep shapes and motion inside canvas. No prose, subjects as text, SVG or external assets.`;
const numberArray = {type:'array',items:{type:'number'}};
export const PROCEDURAL_SCHEMA = {type:'object',additionalProperties:false,required:['version','parts'],properties:{version:{const:1},duration:{type:'number'},parts:{type:'array',items:{type:'object',additionalProperties:false,required:['id'],properties:{
 id:{type:'string'},kind:{enum:['group','ellipse','rect','triangle','curve']},parent:{type:'string'},box:numberArray,fill:{type:'string'},stroke:{type:'string'},sw:{type:'number'},angle:{type:'number'},scale:{type:'number'},pivot:numberArray,z:{type:'number'},align:{type:'array',items:{type:'string'}},margin:{type:'number'},points:{type:'array',items:numberArray},smooth:{type:'boolean'},closed:{type:'boolean'},motion:{type:'array',items:numberArray},mirrorOf:{type:'string'},axis:{enum:['x','y']}
}}}}};
type Part = {id:string;kind?:string;parent?:string;box?:number[];fill?:string;stroke?:string;sw?:number;angle?:number;scale?:number;pivot?:number[];z?:number;align?:string[];margin?:number;points?:number[][];smooth?:boolean;closed?:boolean;motion?:number[][];mirrorOf?:string;axis?:'x'|'y'};
type Resolved = Part & {kind:string;box:number[];w:number;h:number;x:number;y:number;pw:number;ph:number;flipX:boolean;flipY:boolean;depth:number};
type Matrix = [number,number,number,number,number,number];
const identity:Matrix=[1,0,0,1,0,0];
export function multiply(a:Matrix,b:Matrix):Matrix {return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];}
const translate=(x:number,y:number):Matrix=>[1,0,0,1,x,y];
const rotate=(a:number):Matrix=>{const r=a*Math.PI/180;return [Math.cos(r),Math.sin(r),-Math.sin(r),Math.cos(r),0,0];};
const scale=(x:number,y=x):Matrix=>[x,0,0,y,0,0];
const num=(v:number)=>String(Math.round(v*1e5)/1e5);
const fail=(s:string):never=>{throw Error(`Procedural: ${s}`);};
function tuple(v:unknown,n:number,label:string):asserts v is number[]{if(!Array.isArray(v)||v.length!==n||v.some(x=>typeof x!=='number'||!Number.isFinite(x)))fail(`${label} needs ${n} finite numbers`);}
function fields(v:unknown,keys:string[]):asserts v is Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))fail('unknown or invalid fields');}
function finite(v:unknown,min:number,max:number,label:string){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(`invalid ${label}`);}
const paint=(s:unknown)=>typeof s==='string'&&/^(#[a-f\d]{3}|#[a-f\d]{6}|none)$/i.test(s);
export function parseProcedural(raw:string):unknown {
 if(raw.length>64000)fail('response exceeds 64 KB');
 const text=raw.trim().replace(/^```json\s*\n([\s\S]*)\n```$/,'$1');
 try{return JSON.parse(text);}catch{fail('expected one complete JSON scene');}
}
export function compileProcedural(raw:unknown) {
 fields(raw,['version','duration','parts']);if(raw.version!==1)fail('unsupported version');
 const duration=raw.duration??3;finite(duration,.1,10,'duration');
 if(!Array.isArray(raw.parts)||!raw.parts.length||raw.parts.length>24)fail('use 1..24 parts');
 const parts=raw.parts as Part[],byId=new Map<string,Part>();
 for(const p of parts){fields(p,Object.keys(PROCEDURAL_SCHEMA.properties.parts.items.properties));if(typeof p.id!=='string'||! /^[A-Za-z][\w-]{0,39}$/.test(p.id)||byId.has(p.id))fail('unique simple IDs required');byId.set(p.id,p);}
 const resolved=new Map<string,Resolved>(),visiting=new Set<string>();
 function resolve(id:string):Resolved {
  if(resolved.has(id))return resolved.get(id)!;
  if(visiting.has(id))fail('circular parent/mirror dependency');
  const source=byId.get(id);if(!source)fail(`missing reference ${id}`);visiting.add(id);
  let p={...source!},flipX=false,flipY=false;
  if(p.mirrorOf!==undefined){
   if(typeof p.mirrorOf!=='string'||!['x','y'].includes(p.axis??''))fail('mirror requires reference and axis');
   if(Object.keys(p).some(k=>!['id','mirrorOf','axis','fill','stroke','motion','z'].includes(k)))fail('mirror copies geometry; only paint, motion and z may override');
   const ref=resolve(p.mirrorOf);if(ref.kind==='group'||parts.some(child=>child.parent===ref.id))fail('mirror only leaf geometry');
   const {motion:ignored,...base}=ref;void ignored;
   p={...base,...p};flipX=ref.flipX !== (p.axis==='x');flipY=ref.flipY !== (p.axis==='y');
  }else if(p.axis!==undefined)fail('axis requires mirrorOf');
  if(p.parent!==undefined&&typeof p.parent!=='string')fail('invalid parent');
  const parent=p.parent!==undefined?resolve(p.parent):undefined,depth=(parent?.depth??0)+1;
  if(depth>3)fail('hierarchy exceeds three levels');
  if(!['group','ellipse','rect','triangle','curve'].includes(p.kind??''))fail('unsupported geometry');
  tuple(p.box,4,`${id} box`);const [cx,cy,bw,bh]=p.box;
  if(cx<0||cx>1||cy<0||cy>1||bw<=0||bh<=0||bw>1||bh>1)fail(`${id} box must be normalized with positive dimensions`);
  const pw=parent?.w??640,ph=parent?.h??480,w=pw*bw,h=ph*bh;
  if(w<1||h<1)fail(`${id} is smaller than one pixel`);
  let x=cx*pw-w/2,y=cy*ph-h/2;
  const margin=p.margin??.04;finite(margin,0,.4,'margin');
  if(p.align!==undefined){if(!Array.isArray(p.align)||p.align.length!==2||!['left','center','right'].includes(p.align[0])||!['top','middle','bottom'].includes(p.align[1]))fail('invalid alignment');x=p.align[0]==='left'?pw*margin:p.align[0]==='right'?pw*(1-margin)-w:(pw-w)/2;y=p.align[1]==='top'?ph*margin:p.align[1]==='bottom'?ph*(1-margin)-h:(ph-h)/2;}
  finite(p.angle??0,-360,360,'angle');finite(p.scale??1,.1,4,'scale');finite(p.z??0,-100,100,'layer order');
  tuple(p.pivot??[.5,.5],2,'pivot');if(p.pivot?.some(v=>v<0||v>1))fail('pivot must be inside part');
  if(p.kind!=='group'){
   p.fill=p.fill??'none';p.stroke=p.stroke??'none';if(!paint(p.fill)||!paint(p.stroke))fail('paint needs hex color or none');
   finite(p.sw??.02,.001,.1,'stroke width');if(p.fill==='none'&&p.stroke==='none')fail(`${id} has no paint`);
  }else if(p.fill!==undefined||p.stroke!==undefined||p.sw!==undefined)fail('group is an invisible frame');
  for(const flag of ['smooth','closed'] as const)if(p[flag]!==undefined&&typeof p[flag]!=='boolean')fail('invalid curve flag');
  if(p.kind==='curve'){
   if(!Array.isArray(p.points)||p.points.length<(p.closed?3:2)||p.points.length>16)fail('curve needs 2..16 points (3 when closed)');
   for(const point of p.points!){tuple(point,2,'curve point');if(point.some(v=>v<0||v>1))fail('curve coordinates must be 0..1');}
   if(new Set(p.points!.map(v=>v.join(','))).size<(p.closed?3:2))fail('degenerate curve');
   if(p.closed){const area=p.points!.reduce((a,v,i)=>{const next=p.points![(i+1)%p.points!.length];return a+v[0]*next[1]-next[0]*v[1];},0);if(Math.abs(area)<1e-5)fail('closed curve has no area');}
   else if(p.stroke==='none')fail('open curve needs stroke');
  }else if(p.points!==undefined||p.closed!==undefined||p.smooth!==undefined)fail('curve fields on non-curve');
  if(p.motion!==undefined){
   if(!Array.isArray(p.motion)||p.motion.length<2||p.motion.length>8)fail('motion needs 2..8 keys');
   p.motion.forEach((k,i)=>{tuple(k,5,'motion key');if(k[0]<0||k[0]>1||(i>0&&k[0]-p.motion![i-1][0]<.0001)||Math.abs(k[1])>1||Math.abs(k[2])>1||Math.abs(k[3])>360||k[4]<.1||k[4]>4)fail('invalid motion');});
   if(p.motion[0].join(',')!=='0,0,0,0,1'||p.motion.at(-1)![0]!==1)fail('motion starts neutral at t=0 and ends at t=1');
   if(p.motion.every(k=>k.slice(1).join(',')==='0,0,0,1'))fail('motion has no effect');
   if(p.kind==='ellipse'&&Math.abs(w-h)<.001&&(p.pivot??[.5,.5]).every(v=>v===.5)&&!parts.some(c=>c.parent===id)&&p.motion.every(k=>k[1]===0&&k[2]===0&&k[4]===1))fail('rotation of an unmarked circle has no visible effect');
  }
  const r={...p,kind:p.kind!,box:p.box,w,h,x,y,pw,ph,flipX,flipY,depth};resolved.set(id,r);visiting.delete(id);return r;
 }
 parts.forEach(p=>resolve(p.id));
 const ordered=[...resolved.values()];
 for(const p of ordered)if(p.kind==='group'&&!ordered.some(child=>child.parent===p.id))fail('empty group');
 function motion(p:Resolved,t:number){const keys=p.motion;if(!keys)return [t,0,0,0,1];if(t>=1)return keys.at(-1)!;const j=keys.findIndex(k=>k[0]>=t);if(j<=0)return keys[0];const a=keys[j-1],b=keys[j],u=(t-a[0])/(b[0]-a[0]);return a.map((v,i)=>v+(b[i]-v)*u);}
 function local(p:Resolved,t:number):Matrix {
  const k=motion(p,t),pivot=p.pivot??[.5,.5],px=pivot[0]*p.w,py=pivot[1]*p.h;
  const mirror:Matrix=[p.flipX?-1:1,0,0,p.flipY?-1:1,p.flipX?p.pw:0,p.flipY?p.ph:0];
  return [translate(p.x+k[1]*p.pw,p.y+k[2]*p.ph),translate(px,py),rotate((p.angle??0)+k[3]),scale((p.scale??1)*k[4]),translate(-px,-py)].reduce(multiply,mirror);
 }
 function world(p:Resolved,t:number):Matrix{return multiply(p.parent?world(resolved.get(p.parent)!,t):identity,local(p,t));}
 // Conservative boxes, using the native compiler's rotation-adaptive sampling idea.
 // Split at every key before sampling so short, fast motion cannot hide between frames.
 const keyTimes=[...new Set([0,1,...ordered.flatMap(p=>p.motion?.map(k=>k[0])??[])])].sort((a,b)=>a-b);
 const samples=new Set(Array.from({length:121},(_,i)=>i/120));
 for(let i=1;i<keyTimes.length;i++){
  const a=keyTimes[i-1],b=keyTimes[i];
  const rotation=ordered.reduce((sum,p)=>sum+Math.abs(motion(p,b)[3]-motion(p,a)[3]),0);
  const steps=Math.max(2,Math.ceil(rotation/5));
  for(let j=0;j<=steps;j++)samples.add(a+(b-a)*j/steps);
  if(samples.size>4096)fail('animation sampling complexity exceeded');
 }
 const times=[...samples];
 for(const p of ordered.filter(p=>p.kind!=='group'))for(const t of times){
  const m=world(p,t),pad=p.stroke!=='none'?(p.sw??.02)*Math.min(p.w,p.h)/2:0;
  for(const [x,y] of [[-pad,-pad],[p.w+pad,-pad],[p.w+pad,p.h+pad],[-pad,p.h+pad]]){const X=m[0]*x+m[2]*y+m[4],Y=m[1]*x+m[3]*y+m[5];if(X<-.001||Y<-.001||X>640.001||Y>480.001)fail(`${p.id} leaves canvas at t=${num(t)}`);}
 }
 let animations=0;
 function animate(p:Resolved,type:string,values:string[]){if(new Set(values).size===1)return '';if(++animations>32)fail('more than 32 animation tracks');return `<animateTransform attributeName="transform" type="${type}" values="${values.join(';')}" keyTimes="${p.motion!.map(k=>num(k[0])).join(';')}" dur="${duration}s" repeatCount="indefinite"/>`;}
 function render(p:Resolved):string{
  const pivot=p.pivot??[.5,.5],px=p.w*pivot[0],py=p.h*pivot[1];
  const move=p.motion?animate(p,'translate',p.motion.map(k=>`${num(p.x+k[1]*p.pw)} ${num(p.y+k[2]*p.ph)}`)):'';
  const turn=p.motion?animate(p,'rotate',p.motion.map(k=>num((p.angle??0)+k[3]))):'';
  const zoom=p.motion?animate(p,'scale',p.motion.map(k=>num((p.scale??1)*k[4]))):'';
  const style=`fill="${p.fill??'none'}" stroke="${p.stroke??'none'}" stroke-width="${num((p.sw??.02)*Math.min(p.w,p.h))}" stroke-linecap="round" stroke-linejoin="round"`;
  let shape='';
  if(p.kind==='rect')shape=`<rect width="${num(p.w)}" height="${num(p.h)}" ${style}/>`;
  if(p.kind==='ellipse')shape=`<ellipse cx="${num(p.w/2)}" cy="${num(p.h/2)}" rx="${num(p.w/2)}" ry="${num(p.h/2)}" ${style}/>`;
  if(p.kind==='triangle')shape=`<path d="M ${num(p.w/2)} 0 L ${num(p.w)} ${num(p.h)} L 0 ${num(p.h)} Z" ${style}/>`;
  if(p.kind==='curve')shape=`<path d="${brushPath(p.points!.map(([x,y])=>({x:+num(x*p.w),y:+num(y*p.h)})),p.smooth,p.closed)}" ${style}/>`;
  const children=ordered.filter(c=>c.parent===p.id).sort((a,b)=>(a.z??0)-(b.z??0)||parts.findIndex(x=>x.id===a.id)-parts.findIndex(x=>x.id===b.id)).map(render).join('');
  return `<g transform="translate(${p.flipX?p.pw:0} ${p.flipY?p.ph:0}) scale(${p.flipX?-1:1} ${p.flipY?-1:1})"><g id="${p.id}" transform="translate(${num(p.x)} ${num(p.y)})">${move}<g transform="translate(${num(px)} ${num(py)})"><g transform="rotate(${num(p.angle??0)})">${turn}<g transform="scale(${num(p.scale??1)})">${zoom}<g transform="translate(${num(-px)} ${num(-py)})">${shape}${children}</g></g></g></g></g></g>`;
 }
 const roots=ordered.filter(p=>!p.parent).sort((a,b)=>(a.z??0)-(b.z??0)||parts.findIndex(x=>x.id===a.id)-parts.findIndex(x=>x.id===b.id));
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">${roots.map(render).join('')}</svg>`;
 return {svg,parts:ordered.length,animations,sampledFrames:times.length,boundsMethod:'Conservative boxes at 121 uniform times plus key intervals sampled at <=5 degrees total rotation; not a continuous-time proof.',resolved:ordered.map(p=>({id:p.id,parent:p.parent,x:p.x,y:p.y,width:p.w,height:p.h,flipX:p.flipX,flipY:p.flipY})),worldMatrix:(id:string,t:number)=>world(resolved.get(id)??fail('unknown part'),t)};
}
